import type { NavigatorScreenParams } from '@react-navigation/native';
import type { DriveStackParamList } from './DriveStackParamList';

export type TabParamList = {
  Drive: NavigatorScreenParams<DriveStackParamList>;
  Checklists:
    | {
        assignmentId?: string;
      }
    | undefined;
  BacChecklists:
    | {
        assignmentId?: string;
      }
    | undefined;
  Recent: undefined;
  Trash: undefined;
  Notifications: undefined;
  DeptOverview: undefined;
  DeptChecklists:
    | {
        assignmentId?: string;
      }
    | undefined;
  DeptQrInvites: undefined;
  DeptUsers: undefined;
  Storage: undefined;
};
