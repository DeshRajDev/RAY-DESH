import mongoose, { Schema, Document } from 'mongoose';

export type MemoryCategory = 'All' | 'Photos' | 'Videos' | 'Screenshots' | 'Trips' | 'Dates' | 'Birthdays' | 'Special Moments';

export interface IMemoryComment {
  _id?: mongoose.Types.ObjectId;
  userId: mongoose.Types.ObjectId;
  userName: string;
  userAvatar: string;
  text: string;
  createdAt: string;
}

export interface IMemory extends Document {
  coupleId: mongoose.Types.ObjectId;
  title: string;
  description: string;
  date: string;
  time?: string;
  dayNumber?: number | null;
  location?: string;
  category: MemoryCategory;
  mediaUrls: string[];
  imageCaptions?: string[];
  coverUrl: string;
  tags: string[];
  isFavorite: boolean;
  addedById: mongoose.Types.ObjectId;
  likes: number;
  likedBy: mongoose.Types.ObjectId[];
  commentsCount: number;
  comments: IMemoryComment[];
  createdAt: Date;
  updatedAt: Date;
}

const memorySchema = new Schema<IMemory>(
  {
    coupleId: { type: Schema.Types.ObjectId, ref: 'Couple', required: true, index: true },
    title: { type: String, required: true, trim: true },
    description: { type: String, default: '' },
    date: { type: String, required: true },
    time: { type: String, default: '', trim: true },
    dayNumber: { type: Number, default: null, min: 1 },
    location: { type: String, default: '' },
    category: {
      type: String,
      enum: ['All', 'Photos', 'Videos', 'Screenshots', 'Trips', 'Dates', 'Birthdays', 'Special Moments'],
      default: 'Photos',
    },
    mediaUrls: [{ type: String }],
    imageCaptions: [{ type: String }],
    coverUrl: { type: String, default: '' },
    tags: [{ type: String }],
    isFavorite: { type: Boolean, default: false, index: true },
    addedById: { type: Schema.Types.ObjectId, ref: 'User', required: true },
    likes: { type: Number, default: 0 },
    likedBy: [{ type: Schema.Types.ObjectId, ref: 'User' }],
    commentsCount: { type: Number, default: 0 },
    comments: [
      {
        userId: { type: Schema.Types.ObjectId, ref: 'User', required: true },
        userName: { type: String, required: true },
        userAvatar: { type: String, default: '' },
        text: { type: String, required: true, trim: true },
        createdAt: { type: String, default: () => new Date().toISOString() },
      },
    ],
  },
  {
    timestamps: true,
    toJSON: {
      virtuals: true,
      transform: (_doc: any, ret: any) => {
        ret.id = ret._id.toString();
        ret.coupleId = ret.coupleId?.toString();
        ret.addedById = ret.addedById?.toString();
        ret.likedBy = Array.isArray(ret.likedBy) ? ret.likedBy.map((id: any) => id.toString()) : [];
        ret.imageCaptions = Array.isArray(ret.imageCaptions) ? ret.imageCaptions : [];
        ret.comments = Array.isArray(ret.comments)
          ? ret.comments.map((c: any) => ({
              id: c._id ? c._id.toString() : c.id,
              userId: c.userId ? c.userId.toString() : '',
              userName: c.userName,
              userAvatar: c.userAvatar || '',
              text: c.text,
              createdAt: c.createdAt,
            }))
          : [];
        delete ret._id;
        delete ret.__v;
        return ret;
      },
    },
  }
);

memorySchema.index({ coupleId: 1, date: -1 });

export const Memory = mongoose.model<IMemory>('Memory', memorySchema);
