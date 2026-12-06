import mongoose, { Schema, Document, Types } from 'mongoose';

export interface IDailyThought extends Document {
  coupleId: Types.ObjectId;
  dayNumber: number;
  title?: string;
  quote: string;
  scheduledDate: string; // YYYY-MM-DD in Asia/Kolkata
  scheduledAt: Date; // Exact UTC instant for 09:00:00 IST
  isPublished: boolean;
  publishedAt?: Date | null;
  notificationSent: boolean;
  notificationSentAt?: Date | null;
  isCustomized?: boolean;
  source: string;
  createdAt: Date;
  updatedAt: Date;
}

const dailyThoughtSchema = new Schema<IDailyThought>(
  {
    coupleId: { type: Schema.Types.ObjectId, ref: 'Couple', required: true, index: true },
    dayNumber: { type: Number, required: true, min: 1 },
    title: { type: String, default: '', trim: true },
    quote: { type: String, required: true, trim: true },
    scheduledDate: { type: String, required: true },
    scheduledAt: { type: Date, required: true },
    isPublished: { type: Boolean, default: false, index: true },
    publishedAt: { type: Date, default: null },
    notificationSent: { type: Boolean, default: false },
    notificationSentAt: { type: Date, default: null },
    isCustomized: { type: Boolean, default: false },
    source: { type: String, default: '70-days-of-us' },
  },
  {
    timestamps: true,
    toJSON: {
      virtuals: true,
      transform: (_doc: any, ret: any) => {
        ret.id = ret._id.toString();
        ret.coupleId = ret.coupleId?.toString();
        delete ret._id;
        delete ret.__v;
        return ret;
      },
    },
  }
);

dailyThoughtSchema.index({ coupleId: 1, dayNumber: 1 }, { unique: true });
dailyThoughtSchema.index({ coupleId: 1, scheduledDate: 1 }, { unique: true });
dailyThoughtSchema.index({ coupleId: 1, isPublished: 1, dayNumber: -1 });
dailyThoughtSchema.index({ isPublished: 1, scheduledAt: 1 });

export const DailyThought = mongoose.model<IDailyThought>('DailyThought', dailyThoughtSchema);
