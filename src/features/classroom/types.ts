export type FeedEventType = 'JOIN' | 'LEAVE' | 'AWAY' | 'RETURN' | 'OFFLINE' | 'ONLINE' | 'STREAK';

export interface RoomFeedItem {
  id: string;
  type: FeedEventType;
  studentId: string;
  studentName: string;
  timestamp: number;
  streak?: number;
}

export interface StudentStats {
  id: string;
  name: string;
  avatarId?: string | null;
  stars: number;
  correctCount: number;
  incorrectCount: number;
  joinedAt: number;
  lastSeenAt: number;
  isOnline: boolean;
  isHost?: boolean;
  visible: boolean;

  answers: Record<number, boolean>;
  choices?: Record<string, string>;
}

export type RoomConnection = 'idle' | 'connecting' | 'connected' | 'reconnecting' | 'error';

export interface RoomState {
  roomId: string | null;
  roomName: string;
  userName: string;
  isHost: boolean;
  connection: RoomConnection;
  error: string | null;
  participantCount: number;
  focusQuestionId: number | null;
  studentStats: Record<string, StudentStats>;
  feedItems: RoomFeedItem[];
  reportLoading?: boolean;
  reportEvents?: RoomFeedItem[];
  announcement: { id: string; text: string } | null;
}
