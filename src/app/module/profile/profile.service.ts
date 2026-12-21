import { HttpException, HttpStatus, Injectable } from '@nestjs/common';
import { storeDocument } from '../../helpers/documentUpload';
import { fileUpload } from '../../helpers/fileUploder';
import { InjectModel } from '@nestjs/mongoose';
import { Model } from 'mongoose';
import paginationHelper, { IOptions } from 'src/app/helpers/pagenation';
import { IFilterParams } from 'src/app/helpers/pick';
import {
  GeoPoint,
  geocodePostcode,
  looksLikeUkPostcode,
  metersToMiles,
  normalizePostcode,
} from 'src/app/helpers/postcodeGeocoder';

const CARE_COMPANY_PUBLIC_FIELDS =
  'companyName email phoneNumber address postCode websiteLink logo coverPhoto coverageRegions serviceOffered status profileCompletionStatus createdAt userId cqcRegistrationNumber organizationType about serviceHours founded staffCount cqcRating';
import { Agency, AgencyDocument } from '../agency/entities/agency.entity';
import { isOrganizationType } from '../../helpers/cqc';
import {
  ProductSupplier,
  ProductSupplierDocument,
} from '../product-supplier/entities/product-supplier.entity';
import {
  ServiceProvider,
  ServiceProviderDocument,
} from '../service-provider/entities/service-provider.entity';
import { Care, CareDocument } from '../care/entities/care.entity';
import { Company, CompanyDocument } from '../company/entities/company.entity';
import { Family, FamilyDocument } from '../family/entities/family.entity';
import { Payment, PaymentDocument } from '../payment/entities/payment.entity';
import {
  User,
  UserDocument,
  UserRole,
  UserStatus,
} from '../user/entities/user.entity';
import { AdminProfileActionDto } from './dto/admin-profile-action.dto';
import { CreateOrganizationProfileDto } from './dto/create-organization-profile.dto';
import { UpdateOrganizationProfileDto } from './dto/update-organization-profile.dto';
import {
  OrganizationProfile,
  OrganizationProfileDocument,
  OrganizationProfileType,
  ProfileCompletionStatus,
  ProfileStatus,
} from './entities/organization-profile.entity';
import {
  ProfileAuditAction,
  ProfileAuditLog,
  ProfileAuditLogDocument,
} from './entities/profile-audit-log.entity';
import {
  Entitlement,
  EntitlementDocument,
} from '../entitlement/entities/entitlement.entity';
import { Package, PackageDocument } from '../package/entities/package.entity';
import { NotificationService } from '../notification/notification.service';

const PROFILE_ROLE_LABELS: Record<string, string> = {
  agency: 'Recruitment agency',
  supplier: 'Supplier',
  service_provider: 'Service provider',
};

const STATUS_BY_ACTION: Record<ProfileAuditAction, UserStatus> = {
  'approve-profile': 'active',
  'reject-profile': 'rejected',
  'suspend-profile': 'suspended',
  'reactivate-profile': 'active',
};

@Injectable()
export class ProfileService {
  constructor(
    @InjectModel(User.name)
    private readonly userModel: Model<UserDocument>,
    @InjectModel(OrganizationProfile.name)
    private readonly organizationProfileModel: Model<OrganizationProfileDocument>,
    @InjectModel(ProfileAuditLog.name)
    private readonly profileAuditLogModel: Model<ProfileAuditLogDocument>,
    @InjectModel(Family.name)
    private readonly familyModel: Model<FamilyDocument>,
    @InjectModel(Company.name)
    private readonly companyModel: Model<CompanyDocument>,
    @InjectModel(Care.name)
    private readonly careModel: Model<CareDocument>,
    @InjectModel(Agency.name)
    private readonly agencyModel: Model<AgencyDocument>,
    @InjectModel(ProductSupplier.name)
    private readonly productSupplierModel: Model<ProductSupplierDocument>,
    @InjectModel(ServiceProvider.name)
    private readonly serviceProviderModel: Model<ServiceProviderDocument>,
    @InjectModel(Payment.name)
    private readonly paymentModel: Model<PaymentDocument>,
    @InjectModel(Entitlement.name)
    private readonly entitlementModel: Model<EntitlementDocument>,
    @InjectModel(Package.name)
    private readonly packageModel: Model<PackageDocument>,
    private readonly notificationService: NotificationService,
  ) {}

  private normalizeProfileType(profileType: OrganizationProfileType): UserRole {
    return profileType;
  }

  private isOrganizationProfileType(
    role: UserRole | undefined,
  ): role is OrganizationProfileType {
    return (
      role === 'agency' || role === 'supplier' || role === 'service_provider'
    );
  }

  private getCompletion(values: Record<string, unknown>): {
    profileCompletionStatus: ProfileCompletionStatus;
    profileCompletionPercentage: number;
  } {
    const requiredFields = [
      'organizationName',
      'email',
      'phoneNumber',
      'address',
    ];
    const completedFields = requiredFields.filter((field) => {
      const value = values[field];
      return typeof value === 'string' ? value.trim() !== '' : Boolean(value);
    }).length;
    const profileCompletionPercentage = Math.round(
      (completedFields / requiredFields.length) * 100,
    );

    return {
      profileCompletionPercentage,
      profileCompletionStatus:
        profileCompletionPercentage === 100 ? 'complete' : 'incomplete',
    };
  }

  private async syncOrganizationUser(
    userId: string,
    dto: Partial<UpdateOrganizationProfileDto>,
  ) {
    const linkedUserUpdate: Record<string, unknown> = {};
    if (dto.organizationName) linkedUserUpdate.fullName = dto.organizationName;
    if (dto.phoneNumber) linkedUserUpdate.phoneNumber = dto.phoneNumber;
    if (dto.address) linkedUserUpdate.address = dto.address;
    if (dto.city) linkedUserUpdate.city = dto.city;

    if (Object.keys(linkedUserUpdate).length) {
      await this.userModel.findByIdAndUpdate(userId, linkedUserUpdate);
    }
  }

  private async findOrganizationProfile(
    userId: string,
    role: OrganizationProfileType,
  ) {
    const profile = await this.organizationProfileModel.findOne({
      userId,
      profileType: role,
    });

    if (!profile) {
      throw new HttpException(
        `${PROFILE_ROLE_LABELS[role] || 'Organization'} profile not found`,
        HttpStatus.NOT_FOUND,
      );
    }

    return profile;
  }

  async createOrganizationProfile(
    expectedProfileType: OrganizationProfileType,
    createProfileDto: CreateOrganizationProfileDto,
  ) {
    if (createProfileDto.profileType !== expectedProfileType) {
      throw new HttpException('Profile type mismatch', HttpStatus.BAD_REQUEST);
    }

    const user = await this.userModel.findOne({
      email: createProfileDto.email,
    });
    if (user) {
      throw new HttpException('User already exists', HttpStatus.BAD_REQUEST);
    }

    const role = this.normalizeProfileType(createProfileDto.profileType);
    const newUser = await this.userModel.create({
      email: createProfileDto.email,
      role,
      password: createProfileDto.password,
      fullName: createProfileDto.organizationName,
      phoneNumber: createProfileDto.phoneNumber,
      address: createProfileDto.address,
      city: createProfileDto.city,
      status: 'active',
    });

    const { password: _password, ...profileData } = createProfileDto;
    void _password;
    const completion = this.getCompletion({ ...profileData });
    return this.organizationProfileModel.create({
      ...profileData,
      userId: newUser._id,
      status: 'pending',
      ...completion,
    });
  }

  async getMyOrganizationProfile(userId: string, role: UserRole) {
    if (!this.isOrganizationProfileType(role)) {
      throw new HttpException(
        'Organization profile not found',
        HttpStatus.NOT_FOUND,
      );
    }

    return this.findOrganizationProfile(userId, role);
  }

  async updateMyOrganizationProfile(
    userId: string,
    role: UserRole,
    updateProfileDto: UpdateOrganizationProfileDto,
  ) {
    if (!this.isOrganizationProfileType(role)) {
      throw new HttpException(
        'Organization profile not found',
        HttpStatus.NOT_FOUND,
      );
    }

    const currentProfile = await this.findOrganizationProfile(userId, role);
    const {
      password: _password,
      profileType: _profileType,
      ...profileData
    } = updateProfileDto;
    void _password;
    void _profileType;
    const completion = this.getCompletion({
      ...currentProfile.toObject?.(),
      ...profileData,
    });

    const updatedProfile = await this.organizationProfileModel.findOneAndUpdate(
      { userId, profileType: role },
      {
        ...profileData,
        profileType: role,
        ...completion,
      },
      { new: true },
    );

    await this.syncOrganizationUser(userId, profileData);
    return updatedProfile;
  }

  async addVerificationDocuments(
    userId: string,
    files: Express.Multer.File[],
  ) {
    if (!files.length) {
      throw new HttpException('Please choose at least one file', HttpStatus.BAD_REQUEST);
    }
    const user = await this.userModel.findById(userId).select('verificationDocuments');
    if (!user) throw new HttpException('User not found', HttpStatus.NOT_FOUND);
    if ((user.verificationDocuments?.length || 0) + files.length > 20) {
      throw new HttpException('You can upload at most 20 documents', HttpStatus.BAD_REQUEST);
    }
    const stored = await Promise.all(files.map((file) => storeDocument(file)));
    const updated = await this.userModel
      .findByIdAndUpdate(
        userId,
        { $push: { verificationDocuments: { $each: stored } } },
        { new: true },
      )
      .select('verificationDocuments')
      .lean();
    return updated?.verificationDocuments || [];
  }

  async getVerificationDocuments(userId: string) {
    const user = await this.userModel.findById(userId).select('verificationDocuments').lean();
    return user?.verificationDocuments || [];
  }

  async removeVerificationDocument(userId: string, documentId: string) {
    const user = await this.userModel.findById(userId).select('verificationDocuments').lean();
    const doc = (user?.verificationDocuments as any[] | undefined)?.find(
      (d) => String(d._id) === documentId,
    );
    if (!doc) throw new HttpException('Document not found', HttpStatus.NOT_FOUND);
    await this.userModel.updateOne(
      { _id: userId },
      { $pull: { verificationDocuments: { _id: doc._id } } },
    );
    const isImage = String(doc.mimeType || '').startsWith('image/');
    await fileUpload.deleteFromCloudinary(doc.publicId, isImage ? 'image' : 'raw');
    return this.getVerificationDocuments(userId);
  }

  async getAdminProfiles(params: IFilterParams, options: IOptions) {
    const { limit, page, skip, sortBy, sortOrder } = paginationHelper(options);
    const whereConditions: Record<string, unknown> = {};
    const { role, status, search } = params;

    // Admin and family accounts never need profile approval.
    whereConditions.role = role ? role : { $nin: ['admin', 'family'] };
    if (status) whereConditions.status = status;
    if (search) {
      whereConditions.$or = ['fullName', 'email', 'city', 'address'].map(
        (field) => ({
          [field]: { $regex: search, $options: 'i' },
        }),
      );
    }

    const [total, users] = await Promise.all([
      this.userModel.countDocuments(whereConditions),
      this.userModel
        .find(whereConditions)
        .select('fullName email role status city address createdAt')
        .skip(skip)
        .limit(limit)
        .sort({ [sortBy]: sortOrder })
        .lean(),
    ]);

    return {
      meta: { page, limit, total },
      data: users.map((user: any) => ({
        id: user._id,
        name: user.fullName || '',
        email: user.email,
        role: user.role,
        status: user.status,
        location: [user.city, user.address].filter(Boolean).join(', '),
        createdAt: user.createdAt,
      })),
    };
  }

  async getAdminProfile(userId: string) {
    const user = await this.userModel
      .findById(userId)
      .select('-password -otp -otpExpiry -verifiedForget -__v')
      .lean();

    if (!user) {
      throw new HttpException('Profile not found', HttpStatus.NOT_FOUND);
    }

    const role = (user as { role?: UserRole }).role;
    let profile: unknown = null;

    if (role === 'family') {
      profile = await this.familyModel.findOne({ userId }).lean();
    } else if (role === 'care_company') {
      profile = await this.companyModel.findOne({ userId }).lean();
    } else if (role === 'carer') {
      profile = await this.careModel.findOne({ userId }).lean();
    } else if (role === 'agency') {
      profile =
        (await this.agencyModel.findOne({ userId }).lean()) ||
        (await this.organizationProfileModel
          .findOne({ userId, profileType: role })
          .lean());
    } else if (role === 'supplier') {
      profile =
        (await this.productSupplierModel.findOne({ userId }).lean()) ||
        (await this.organizationProfileModel
          .findOne({ userId, profileType: role })
          .lean());
    } else if (role === 'service_provider') {
      profile =
        (await this.serviceProviderModel.findOne({ userId }).lean()) ||
        (await this.organizationProfileModel
          .findOne({ userId, profileType: role })
          .lean());
    } else if (this.isOrganizationProfileType(role)) {
      profile = await this.organizationProfileModel
        .findOne({ userId, profileType: role })
        .lean();
    }

    return { user, profile };
  }

  async updateProfileStatus(
    action: ProfileAuditAction,
    actorUserId: string,
    dto: AdminProfileActionDto,
  ) {
    const user = await this.userModel.findById(dto.userId);
    if (!user) {
      throw new HttpException('Profile not found', HttpStatus.NOT_FOUND);
    }

    const previousStatus = user.status;
    const nextStatus = STATUS_BY_ACTION[action];
    user.status = nextStatus;
    await user.save();

    await this.updateBackingProfileStatus(String(user._id), user.role, action);

    await this.profileAuditLogModel.create({
      actorUserId,
      targetUserId: dto.userId,
      targetRole: user.role,
      action,
      previousStatus,
      nextStatus,
      reason: dto.reason,
    });

    if (action === 'approve-profile' || action === 'reject-profile') {
      await this.notificationService.notifyEmail({
        event:
          action === 'approve-profile'
            ? 'profile_approved'
            : 'profile_rejected',
        recipientEmail: user.email,
        recipientName: user.fullName,
        recipientUserId: String(user._id),
        templateData: {
          profileRole: user.role,
          reason: dto.reason,
        },
        metadata: {
          actorUserId,
          targetUserId: dto.userId,
          previousStatus,
          nextStatus,
          action,
        },
      });
    }

    return {
      userId: dto.userId,
      role: user.role,
      previousStatus,
      status: nextStatus,
      action,
    };
  }

  private async updateBackingProfileStatus(
    userId: string,
    role: UserRole,
    action: ProfileAuditAction,
  ) {
    const profileStatusByAction: Record<ProfileAuditAction, ProfileStatus> = {
      'approve-profile': 'approved',
      'reject-profile': 'rejected',
      'suspend-profile': 'suspended',
      'reactivate-profile': 'approved',
    };
    const status = profileStatusByAction[action];

    if (role === 'care_company') {
      await this.companyModel.findOneAndUpdate({ userId }, { status });
      return;
    }

    if (role === 'agency') {
      await this.agencyModel.findOneAndUpdate({ userId }, { status });
      await this.organizationProfileModel.findOneAndUpdate(
        { userId, profileType: role },
        { status },
      );
      return;
    }

    if (role === 'supplier') {
      await this.productSupplierModel.findOneAndUpdate({ userId }, { status });
      await this.organizationProfileModel.findOneAndUpdate(
        { userId, profileType: role },
        { status },
      );
      return;
    }

    if (role === 'service_provider') {
      await this.serviceProviderModel.findOneAndUpdate({ userId }, { status });
      await this.organizationProfileModel.findOneAndUpdate(
        { userId, profileType: role },
        { status },
      );
      return;
    }

    if (role === 'carer') {
      const isActive =
        action === 'approve-profile' || action === 'reactivate-profile';
      await this.careModel.findOneAndUpdate({ userId }, { isActive });
      return;
    }

    if (this.isOrganizationProfileType(role)) {
      await this.organizationProfileModel.findOneAndUpdate(
        { userId, profileType: role },
        { status },
      );
    }
  }

  private buildSearchConditions(
    params: IFilterParams,
    textFields: string[],
  ): Record<string, unknown> {
    const whereConditions: Record<string, unknown> = {};
    const { search, city, postCode } = params;

    if (search) {
      whereConditions.$or = textFields.map((field) => ({
        [field]: { $regex: search, $options: 'i' },
      }));
    }
    if (city) {
      whereConditions.city = { $regex: city, $options: 'i' };
    }
    if (postCode) {
      whereConditions.postCode = { $regex: postCode, $options: 'i' };
    }

    return whereConditions;
  }

  async searchCareCompanies(params: IFilterParams, options: IOptions) {
    const { limit, page, skip, sortBy, sortOrder } = paginationHelper(options);

    // A postcode (in `postCode`, or typed into `search`) switches the directory
    // to "nearest first": every approved company is returned, ordered by
    // distance, with no distance limit.
    const postcodeQuery = looksLikeUkPostcode(params.postCode)
      ? params.postCode
      : looksLikeUkPostcode(params.search)
        ? params.search
        : undefined;
    const origin = postcodeQuery ? await geocodePostcode(postcodeQuery) : null;

    // Optional "Care Company" / "Care Home" / "Nursing Home" filter.
    // Records created before this field existed count as care companies.
    const typeFilter: Record<string, unknown> = {};
    if (isOrganizationType(params.organizationType)) {
      typeFilter.organizationType =
        params.organizationType === 'care_company'
          ? { $in: ['care_company', null] }
          : params.organizationType;
    }

    if (origin && postcodeQuery) {
      return this.searchCareCompaniesByDistance(
        origin,
        postcodeQuery,
        { page, limit, skip },
        typeFilter,
      );
    }

    const whereConditions: Record<string, unknown> = {
      ...this.buildSearchConditions(params, [
        'companyName',
        'email',
        'address',
        'postCode',
        'cqcRegistrationNumber',
      ]),
      ...typeFilter,
      status: 'approved' as const,
    };

    const [total, companies] = await Promise.all([
      this.companyModel.countDocuments(whereConditions),
      this.companyModel
        .find(whereConditions)
        .select(CARE_COMPANY_PUBLIC_FIELDS)
        .skip(skip)
        .limit(limit)
        .sort({ [sortBy]: sortOrder })
        .lean(),
    ]);

    return {
      meta: { page, limit, total },
      data: companies.map((company: any) => this.toPublicCareCompany(company)),
    };
  }

  /**
   * Nearest-first listing. Companies with coordinates come first, sorted by
   * distance from `origin`; approved companies without a usable postcode follow
   * at the end (newest first), so nobody is hidden from the directory.
   */
  private async searchCareCompaniesByDistance(
    origin: GeoPoint,
    postcode: string,
    { page, limit, skip }: { page: number; limit: number; skip: number },
    typeFilter: Record<string, unknown> = {},
  ) {
    const approved = { status: 'approved', ...typeFilter };
    const located = {
      ...approved,
      'location.coordinates.1': { $exists: true },
    };
    const unlocated = {
      ...approved,
      'location.coordinates.1': { $exists: false },
    };

    const [locatedTotal, unlocatedTotal] = await Promise.all([
      this.companyModel.countDocuments(located),
      this.companyModel.countDocuments(unlocated),
    ]);

    let nearby: any[] = [];
    if (skip < locatedTotal) {
      nearby = await this.companyModel.aggregate([
        {
          $geoNear: {
            near: origin,
            distanceField: 'distanceMeters',
            spherical: true,
            query: approved,
            key: 'location',
          },
        },
        { $skip: skip },
        { $limit: limit },
      ]);
    }

    let rest: any[] = [];
    const remaining = limit - nearby.length;
    if (remaining > 0 && unlocatedTotal > 0) {
      rest = await this.companyModel
        .find(unlocated)
        .select(CARE_COMPANY_PUBLIC_FIELDS)
        .sort({ createdAt: -1 })
        .skip(Math.max(0, skip - locatedTotal))
        .limit(remaining)
        .lean();
    }

    return {
      meta: {
        page,
        limit,
        total: locatedTotal + unlocatedTotal,
        sortedBy: 'distance',
        postcode: normalizePostcode(postcode),
      },
      data: [
        ...nearby.map((company) => ({
          ...this.toPublicCareCompany(company),
          distanceMiles: metersToMiles(company.distanceMeters),
        })),
        ...rest.map((company) => ({
          ...this.toPublicCareCompany(company),
          distanceMiles: null,
        })),
      ],
    };
  }

  private toPublicCareCompany(company: any) {
    return {
      id: company._id,
      userId: company.userId ? String(company.userId) : undefined,
      companyName: company.companyName,
      email: company.email,
      phoneNumber: company.phoneNumber,
      address: company.address,
      postCode: company.postCode,
      websiteLink: company.websiteLink,
      logo: company.logo,
      coverPhoto: company.coverPhoto,
      coverageRegions: company.coverageRegions || [],
      serviceOffered: company.serviceOffered || [],
      organizationType: company.organizationType || 'care_company',
      cqcRegistrationNumber: company.cqcRegistrationNumber || undefined,
      about: company.about || undefined,
      serviceHours: company.serviceHours || undefined,
      founded: company.founded || undefined,
      staffCount: company.staffCount || undefined,
      cqcRating: company.cqcRating || undefined,
      status: company.status,
      profileCompletionStatus: company.profileCompletionStatus,
      createdAt: company.createdAt,
    };
  }

  async searchOrganizationDirectory(
    profileType: OrganizationProfileType,
    params: IFilterParams,
    options: IOptions,
  ) {
    const { limit, page, skip, sortBy, sortOrder } = paginationHelper(options);

    let specificModelResults: any[] = [];
    let specificModelTotal = 0;

    if (profileType === 'agency') {
      const searchCond = this.buildSearchConditions(params, [
        'name',
        'email',
        'address',
        'discription',
        'specialisations',
      ]);
      const whereConditions = { ...searchCond, status: 'approved' };
      const [count, items] = await Promise.all([
        this.agencyModel.countDocuments(whereConditions as any),
        this.agencyModel
          .find(whereConditions as any)
          .skip(skip)
          .limit(limit)
          .sort({ [sortBy]: sortOrder })
          .lean(),
      ]);
      specificModelTotal = count;
      specificModelResults = items.map((a: any) => ({
        id: a._id,
        userId: a.userId ? String(a.userId) : undefined,
        organizationName: a.name || 'Agency Name',
        email: a.email,
        phoneNumber: a.phoneNumber || '',
        address: a.address || '',
        city: a.city || a.address || '',
        postCode: a.postCode || '',
        websiteLink: a.website || '',
        logo: a.logoUrl || undefined,
        coverPhoto: a.bannerUrl || undefined,
        description: a.discription || '',
        services: a.specialisations || [],
        status: a.status || 'approved',
        profileCompletionStatus: a.profileCompletionStatus || 'complete',
        createdAt: a.createdAt,
      }));
    } else if (profileType === 'supplier') {
      const searchCond = this.buildSearchConditions(params, [
        'name',
        'storeName',
        'email',
        'address',
        'description',
      ]);
      const whereConditions = { ...searchCond, status: 'approved' };
      const [count, items] = await Promise.all([
        this.productSupplierModel.countDocuments(whereConditions as any),
        this.productSupplierModel
          .find(whereConditions as any)
          .skip(skip)
          .limit(limit)
          .sort({ [sortBy]: sortOrder })
          .lean(),
      ]);
      specificModelTotal = count;
      specificModelResults = items.map((s: any) => ({
        id: s._id,
        organizationName: s.storeName || s.name || 'Supplier Name',
        email: s.email,
        phoneNumber: s.phoneNumber || '',
        address: s.address || '',
        city: s.state || s.city || '',
        postCode: s.postCode || '',
        websiteLink: s.websiteLink || '',
        description: s.description || '',
        services: [],
        status: s.status || 'approved',
        profileCompletionStatus: s.profileCompletionStatus || 'complete',
        createdAt: s.createdAt,
      }));
    } else if (profileType === 'service_provider') {
      const searchCond = this.buildSearchConditions(params, [
        'name',
        'companyName',
        'email',
        'address',
        'bussinessDescription',
      ]);
      const whereConditions = { ...searchCond, status: 'approved' };
      const [count, items] = await Promise.all([
        this.serviceProviderModel.countDocuments(whereConditions as any),
        this.serviceProviderModel
          .find(whereConditions as any)
          .skip(skip)
          .limit(limit)
          .sort({ [sortBy]: sortOrder })
          .lean(),
      ]);
      specificModelTotal = count;
      specificModelResults = items.map((sp: any) => ({
        id: sp._id,
        organizationName: sp.companyName || sp.name || 'Service Provider',
        email: sp.email,
        phoneNumber: sp.phoneNumber || '',
        address: sp.address || '',
        city: sp.serviceCoverArea || sp.city || '',
        postCode: sp.postCode || '',
        websiteLink: sp.websiteLink || '',
        description: sp.bussinessDescription || '',
        services: [],
        status: sp.status || 'approved',
        profileCompletionStatus: sp.profileCompletionStatus || 'complete',
        createdAt: sp.createdAt,
      }));
    }

    const orgSearchCond = this.buildSearchConditions(params, [
      'organizationName',
      'email',
      'address',
      'city',
      'postCode',
      'services',
    ]);
    const orgWhereConditions = {
      ...orgSearchCond,
      profileType,
      status: 'approved',
    };

    const [orgTotal, orgProfiles] = await Promise.all([
      this.organizationProfileModel.countDocuments(orgWhereConditions as any),
      this.organizationProfileModel
        .find(orgWhereConditions as any)
        .skip(skip)
        .limit(limit)
        .sort({ [sortBy]: sortOrder })
        .lean(),
    ]);

    const mappedOrgProfiles = orgProfiles.map((profile: any) => ({
      id: profile._id,
      organizationName: profile.organizationName,
      email: profile.email,
      phoneNumber: profile.phoneNumber || '',
      address: profile.address || '',
      city: profile.city || '',
      postCode: profile.postCode || '',
      websiteLink: profile.websiteLink || '',
      description: profile.description || '',
      services: profile.services || [],
      status: profile.status,
      profileCompletionStatus: profile.profileCompletionStatus,
      createdAt: profile.createdAt,
    }));

    const combinedMap = new Map<string, any>();
    specificModelResults.forEach((item) => {
      combinedMap.set(item.email || String(item.id), item);
    });
    mappedOrgProfiles.forEach((item) => {
      if (!combinedMap.has(item.email || String(item.id))) {
        combinedMap.set(item.email || String(item.id), item);
      }
    });

    const combinedList = Array.from(combinedMap.values());
    const total = Math.max(specificModelTotal + orgTotal, combinedList.length);

    return {
      meta: { page, limit, total },
      data: combinedList.slice(0, limit),
    };
  }

  private async assertRestrictedCarerDirectoryAccess(userId: string) {
    const user = await this.userModel
      .findById(userId)
      .select('role status')
      .lean();
    if (!user) {
      throw new HttpException('Unauthorized', HttpStatus.UNAUTHORIZED);
    }

    const role = (user as { role?: UserRole }).role;
    const status = (user as { status?: UserStatus }).status;
    const allowedRoles: UserRole[] = [
      'care_company',
      'agency',
      'supplier',
      'service_provider',
    ];

    if (!role || !allowedRoles.includes(role) || status !== 'active') {
      throw new HttpException(
        'Restricted carer directory requires an approved organization account',
        HttpStatus.FORBIDDEN,
      );
    }

    if (role === 'care_company') {
      const approvedCompany = await this.companyModel.findOne({
        userId,
        status: 'approved',
      });
      if (!approvedCompany) {
        throw new HttpException(
          'Restricted carer directory requires an approved organization account',
          HttpStatus.FORBIDDEN,
        );
      }
    } else if (this.isOrganizationProfileType(role)) {
      const approvedProfile = await this.organizationProfileModel.findOne({
        userId,
        profileType: role,
        status: 'approved',
      });
      if (!approvedProfile) {
        throw new HttpException(
          'Restricted carer directory requires an approved organization account',
          HttpStatus.FORBIDDEN,
        );
      }
    }

    const activeEntitlement = await this.entitlementModel
      .findOne({
        user: userId,
        status: 'active',
        endDate: { $gte: new Date() },
      })
      .populate('package');

    if (!activeEntitlement) {
      throw new HttpException(
        'Restricted carer directory requires an active paid membership',
        HttpStatus.FORBIDDEN,
      );
    }

    const pkg = activeEntitlement.package as unknown as { type?: string };
    if (pkg?.type !== 'membership') {
      throw new HttpException(
        'Restricted carer directory requires an active membership package',
        HttpStatus.FORBIDDEN,
      );
    }
  }

  async searchCarers(params: IFilterParams, options: IOptions) {
    const { limit, page, skip, sortBy, sortOrder } = paginationHelper(options);
    const {
      search,
      city,
      postCode,
      skills,
      specialisms,
      yearsOfExperience,
      isAvailable,
      hasDrivingLicense,
      hasVehicle,
      shifts,
    } = params;
    const whereConditions: Record<string, unknown> = {
      isActive: true,
    };

    if (search) {
      whereConditions.$or = [
        'careName',
        'address',
        'postCode',
        'professionalSummary',
      ].map((field) => ({
        [field]: { $regex: search, $options: 'i' },
      }));
    }
    if (city) whereConditions.address = { $regex: city, $options: 'i' };
    if (postCode)
      whereConditions.postCode = { $regex: postCode, $options: 'i' };
    if (skills) whereConditions.skills = { $in: String(skills).split(',') };
    if (specialisms) {
      whereConditions.specialisms = { $in: String(specialisms).split(',') };
    }
    if (yearsOfExperience) {
      whereConditions.yearsOfExperience = { $gte: Number(yearsOfExperience) };
    }
    if (typeof isAvailable !== 'undefined') {
      whereConditions.isAvailable = String(isAvailable) === 'true';
    }
    if (typeof hasDrivingLicense !== 'undefined') {
      whereConditions.hasDrivingLicense = String(hasDrivingLicense) === 'true';
    }
    if (typeof hasVehicle !== 'undefined') {
      whereConditions.hasVehicle = String(hasVehicle) === 'true';
    }
    if (shifts) whereConditions.shifts = shifts;

    const [total, carers] = await Promise.all([
      this.careModel.countDocuments(whereConditions),
      this.careModel
        .find(whereConditions)
        .select(
          'careName profilePicture phoneNumber email hasDrivingLicense hasVehicle address postCode shifts specialisms yearsOfExperience skills isAvailable professionalSummary profileCompletionStatus createdAt dbsCertificate',
        )
        .skip(skip)
        .limit(limit)
        .sort({ [sortBy]: sortOrder })
        .lean(),
    ]);

    return {
      meta: { page, limit, total },
      data: carers.map((carer: any) => ({
        id: carer._id,
        careName: carer.careName,
        profilePicture: carer.profilePicture,
        // Only whether a DBS certificate was uploaded; the file itself stays private.
        hasDbsCertificate: Boolean(carer.dbsCertificate),
        phoneNumber: carer.phoneNumber,
        email: carer.email,
        hasDrivingLicense: carer.hasDrivingLicense,
        hasVehicle: carer.hasVehicle,
        address: carer.address,
        postCode: carer.postCode,
        shifts: carer.shifts,
        specialisms: carer.specialisms || [],
        yearsOfExperience: carer.yearsOfExperience,
        skills: carer.skills || [],
        isAvailable: carer.isAvailable,
        professionalSummary: carer.professionalSummary,
        profileCompletionStatus: carer.profileCompletionStatus,
        createdAt: carer.createdAt,
      })),
    };
  }

  async searchRestrictedCarers(
    requesterUserId: string,
    params: IFilterParams,
    options: IOptions,
  ) {
    await this.assertRestrictedCarerDirectoryAccess(requesterUserId);

    const { limit, page, skip, sortBy, sortOrder } = paginationHelper(options);
    const {
      search,
      city,
      postCode,
      skills,
      specialisms,
      yearsOfExperience,
      isAvailable,
      hasDrivingLicense,
      hasVehicle,
      shifts,
    } = params;
    const whereConditions: Record<string, unknown> = {
      isActive: true,
    };

    if (search) {
      whereConditions.$or = ['careName', 'address', 'postCode'].map(
        (field) => ({
          [field]: { $regex: search, $options: 'i' },
        }),
      );
    }
    if (city) whereConditions.address = { $regex: city, $options: 'i' };
    if (postCode)
      whereConditions.postCode = { $regex: postCode, $options: 'i' };
    if (skills) whereConditions.skills = { $in: String(skills).split(',') };
    if (specialisms) {
      whereConditions.specialisms = { $in: String(specialisms).split(',') };
    }
    if (yearsOfExperience) {
      whereConditions.yearsOfExperience = { $gte: Number(yearsOfExperience) };
    }
    if (typeof isAvailable !== 'undefined') {
      whereConditions.isAvailable = String(isAvailable) === 'true';
    }
    if (typeof hasDrivingLicense !== 'undefined') {
      whereConditions.hasDrivingLicense = String(hasDrivingLicense) === 'true';
    }
    if (typeof hasVehicle !== 'undefined') {
      whereConditions.hasVehicle = String(hasVehicle) === 'true';
    }
    if (shifts) whereConditions.shifts = shifts;

    const [total, carers] = await Promise.all([
      this.careModel.countDocuments(whereConditions),
      this.careModel
        .find(whereConditions)
        .select(
          'careName profilePicture phoneNumber email hasDrivingLicense hasVehicle address postCode shifts specialisms yearsOfExperience skills isAvailable profileCompletionStatus createdAt',
        )
        .skip(skip)
        .limit(limit)
        .sort({ [sortBy]: sortOrder })
        .lean(),
    ]);

    return {
      meta: { page, limit, total },
      data: carers.map((carer: any) => ({
        id: carer._id,
        careName: carer.careName,
        profilePicture: carer.profilePicture,
        phoneNumber: carer.phoneNumber,
        email: carer.email,
        hasDrivingLicense: carer.hasDrivingLicense,
        hasVehicle: carer.hasVehicle,
        address: carer.address,
        postCode: carer.postCode,
        shifts: carer.shifts,
        specialisms: carer.specialisms || [],
        yearsOfExperience: carer.yearsOfExperience,
        skills: carer.skills || [],
        isAvailable: carer.isAvailable,
        profileCompletionStatus: carer.profileCompletionStatus,
        createdAt: carer.createdAt,
      })),
    };
  }

  async getCommunityStats() {
    const [
      totalUsers,
      totalCarers,
      totalCompanies,
      totalAgencies,
      recentCarers,
      recentUsers,
    ] = await Promise.all([
      this.userModel.countDocuments({
        status: { $ne: 'deleted' as UserStatus },
      }),
      this.careModel.countDocuments(),
      this.companyModel.countDocuments({ status: 'approved' }),
      this.organizationProfileModel.countDocuments({
        profileType: 'agency',
        status: 'approved',
      }),
      this.careModel
        .find({
          profilePicture: { $exists: true, $ne: '' },
        })
        .select('careName profilePicture')
        .sort({ createdAt: -1 })
        .limit(8)
        .lean(),
      this.userModel
        .find({
          profilePicture: { $exists: true, $ne: '' },
          status: 'active',
        })
        .select('fullName profilePicture role')
        .sort({ createdAt: -1 })
        .limit(8)
        .lean(),
    ]);

    const memberAvatars: Array<{ name: string; image: string; role?: string }> =
      [];

    // Collect carers first
    for (const c of recentCarers) {
      if (
        c.profilePicture &&
        !memberAvatars.some((a) => a.image === c.profilePicture)
      ) {
        memberAvatars.push({
          name: (c as any).careName || 'Carer',
          image: c.profilePicture,
          role: 'Carer',
        });
      }
      if (memberAvatars.length >= 4) break;
    }

    // Then other users if needed
    for (const u of recentUsers) {
      if (memberAvatars.length >= 6) break;
      if (
        u.profilePicture &&
        !memberAvatars.some((a) => a.image === u.profilePicture)
      ) {
        memberAvatars.push({
          name: (u as any).fullName || 'Member',
          image: u.profilePicture,
          role: (u as any).role || 'Member',
        });
      }
    }

    const calculatedTotal = Math.max(
      totalUsers,
      totalCarers + totalCompanies + totalAgencies,
    );

    return {
      totalMembers: calculatedTotal,
      totalCarers,
      totalCompanies,
      totalAgencies,
      avatars: memberAvatars,
    };
  }
}
