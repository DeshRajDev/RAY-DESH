import mongoose, { Schema, Document, Types } from 'mongoose';

export type WishScheduleType = 'morning' | 'night';
export type WishSource = 'historical-oct-dec' | 'historical-dec-13-16' | 'scheduled-cron';

export interface IWish extends Document {
  coupleId: Types.ObjectId;
  senderId: Types.ObjectId;
  senderRole: 'partner1' | 'partner2';
  date: string; // YYYY-MM-DD in Asia/Kolkata
  scheduleType: WishScheduleType;
  scheduledTime: '11:11 AM' | '11:11 PM';
  scheduledAt: Date;
  sequenceOrder: number;
  content: string;
  imageUrl: string;
  idempotencyKey: string;
  source: WishSource;
  createdAt: Date;
  updatedAt: Date;
}

const wishSchema = new Schema<IWish>(
  {
    coupleId: { type: Schema.Types.ObjectId, ref: 'Couple', required: true, index: true },
    senderId: { type: Schema.Types.ObjectId, ref: 'User', required: true },
    senderRole: { type: String, enum: ['partner1', 'partner2'], default: 'partner1' },
    date: { type: String, required: true, index: true },
    scheduleType: { type: String, enum: ['morning', 'night'], required: true, index: true },
    scheduledTime: { type: String, enum: ['11:11 AM', '11:11 PM'], required: true },
    scheduledAt: { type: Date, required: true, index: true },
    sequenceOrder: { type: Number, required: true, default: 1, min: 1 },
    content: { type: String, required: true },
    imageUrl: { type: String, required: true, default: '/Wishes/Rays-wish.png' },
    idempotencyKey: { type: String, required: true },
    source: {
      type: String,
      enum: ['historical-oct-dec', 'historical-dec-13-16', 'scheduled-cron'],
      required: true,
    },
  },
  {
    timestamps: true,
    toJSON: {
      virtuals: true,
      transform: (_doc: any, ret: any) => {
        ret.id = ret._id.toString();
        ret.coupleId = ret.coupleId?.toString();
        ret.senderId = ret.senderId?.toString();
        delete ret._id;
        delete ret.__v;
        return ret;
      },
    },
  }
);

wishSchema.index({ coupleId: 1, idempotencyKey: 1 }, { unique: true });
wishSchema.index({ coupleId: 1, scheduledAt: -1, sequenceOrder: 1 });
wishSchema.index({ coupleId: 1, scheduleType: 1, scheduledAt: -1, sequenceOrder: 1 });

export const Wish = mongoose.model<IWish>('Wish', wishSchema);
