import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import mongoose, { HydratedDocument, Types } from 'mongoose';
import { geocodePostcode } from '../../../helpers/postcodeGeocoder';
import { ORGANIZATION_TYPES } from '../../../helpers/cqc';

export type CompanyDocument = HydratedDocument<Company>;

const LocationSchema = new mongoose.Schema(
  {
    type: { type: String, enum: ['Point'], default: 'Point' },
    coordinates: { type: [Number], required: true },
  },
  { _id: false },
);

@Schema({ timestamps: true })
export class Company {
  @Prop({ type: mongoose.Schema.Types.ObjectId, ref: 'User' })
  userId!: Types.ObjectId;

  @Prop({ unique: true })
  companyName!: string;

  @Prop()
  email!: string;

  @Prop()
  phoneNumber!: string;

  @Prop()
  registerNumber!: string;

  /** CQC (Care Quality Commission) ID, e.g. 1-101234567. */
  @Prop({ trim: true })
  cqcRegistrationNumber?: string;

  /** Care Company, Care Home or Nursing Home. */
  @Prop({ enum: ORGANIZATION_TYPES, default: 'care_company' })
  organizationType?: string;

  @Prop()
  websiteLink!: string;

  @Prop()
  address!: string;

  @Prop({ type: LocationSchema })
  location!: {
    type: 'Point';
    coordinates: [number, number];
  };

  @Prop()
  postCode!: string;

  @Prop()
  logo?: string;

  @Prop()
  coverPhoto?: string;

  @Prop()
  coverageRegions?: string[];

  @Prop()
  serviceOffered?: string[];

  @Prop()
  tradingName?: string;

  @Prop()
  about?: string;

  @Prop()
  serviceHours?: string;

  @Prop()
  founded?: string;

  @Prop()
  staffCount?: string;

  @Prop()
  locationsCount?: string;

  @Prop()
  cqcRating?: string;

  @Prop({ enum: ['approved', 'pending', 'rejected'], default: 'pending' })
  status?: string;

  @Prop({ enum: ['incomplete', 'complete'], default: 'incomplete' })
  profileCompletionStatus!: string;

  @Prop({ default: 0 })
  profileCompletionPercentage!: number;

  @Prop()
  cvResume!: string;

  @Prop()
  supportingDocuments?: string[];
}

export const CompanySchema = SchemaFactory.createForClass(Company);

// Geo index so the public directory can be sorted by distance from a postcode.
CompanySchema.index({ location: '2dsphere' });

/**
 * Keep `location` in step with `postCode`: whenever a postcode is saved and the
 * caller did not send its own coordinates, look the postcode up (postcodes.io)
 * and store the point. A postcode that cannot be found clears the old point so
 * the company is never placed at a stale location.
 */
const hasCoordinates = (value: unknown): boolean => {
  const coords = (value as { coordinates?: unknown } | null | undefined)
    ?.coordinates;
  return (
    Array.isArray(coords) &&
    coords.length === 2 &&
    coords.every((n) => Number.isFinite(Number(n)))
  );
};

CompanySchema.pre('save', async function () {
  const callerSentLocation =
    this.isModified('location') && hasCoordinates(this.location);
  const shouldGeocode =
    !callerSentLocation &&
    (this.isModified('postCode') ||
      (Boolean(this.postCode) && !hasCoordinates(this.location)));
  if (!shouldGeocode) return;

  const point = await geocodePostcode(this.postCode);
  if (point) {
    this.set('location', point);
  } else if (this.isModified('postCode') || !hasCoordinates(this.location)) {
    this.set('location', undefined);
  }
});

CompanySchema.pre(['findOneAndUpdate', 'updateOne'], async function () {
  const update = this.getUpdate() as Record<string, any> | null;
  if (!update || Array.isArray(update)) return;

  const $set = (update.$set ?? {}) as Record<string, any>;
  const hasPostCode = 'postCode' in update || 'postCode' in $set;
  const callerSentLocation = hasCoordinates($set.location ?? update.location);
  if (!hasPostCode || callerSentLocation) return;

  // Drop an empty "location: undefined" that comes from spreading a DTO.
  delete update.location;
  delete $set.location;

  const postCode = 'postCode' in $set ? $set.postCode : update.postCode;
  const point = await geocodePostcode(postCode);
  if (point) {
    update.$set = { ...$set, location: point };
  } else {
    update.$unset = { ...(update.$unset ?? {}), location: 1 };
  }
  this.setUpdate(update);
});
