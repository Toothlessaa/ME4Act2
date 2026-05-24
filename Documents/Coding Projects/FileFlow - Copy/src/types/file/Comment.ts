export interface Comment {
  id: string;
  userId: string;
  userName: string;
  text: string;
  timestamp: string;
  replies?: Comment[];
}
