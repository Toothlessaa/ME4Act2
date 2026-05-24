export type DesktopNewAction =
  | 'open_menu'
  | 'new_folder'
  | 'file_upload'
  | 'folder_upload'
  | 'google_docs'
  | 'google_sheets'
  | 'google_slides'
  | 'google_vids'
  | 'google_forms'
  | 'more';

export type DesktopSidebarTarget =
  | 'home'
  | 'activity'
  | 'checklists'
  | 'bac_checklists'
  | 'dept_checklists'
  | 'workspaces'
  | 'my_drive'
  | 'shared_with_me'
  | 'recent'
  | 'starred'
  | 'spam'
  | 'trash'
  | 'storage';

type DesktopNewListener = (action: DesktopNewAction) => void;
type DesktopSidebarListener = (target: DesktopSidebarTarget) => void;

const newActionListeners = new Set<DesktopNewListener>();
const sidebarListeners = new Set<DesktopSidebarListener>();
let pendingNewAction: DesktopNewAction | null = null;
let pendingSidebarTarget: DesktopSidebarTarget | null = null;

export function emitDesktopNewAction(action: DesktopNewAction = 'open_menu'): void {
  pendingNewAction = action;
  let handled = false;

  newActionListeners.forEach((listener) => {
    handled = true;
    listener(action);
  });

  if (handled) {
    pendingNewAction = null;
  }
}

export function subscribeDesktopNewAction(listener: DesktopNewListener): () => void {
  newActionListeners.add(listener);

  return () => {
    newActionListeners.delete(listener);
  };
}

export function consumeDesktopNewAction(): DesktopNewAction | null {
  const action = pendingNewAction;
  pendingNewAction = null;
  return action;
}

export function emitDesktopSidebarTarget(target: DesktopSidebarTarget): void {
  pendingSidebarTarget = target;
  sidebarListeners.forEach((listener) => {
    listener(target);
  });
}

export function subscribeDesktopSidebarTarget(listener: DesktopSidebarListener): () => void {
  sidebarListeners.add(listener);

  return () => {
    sidebarListeners.delete(listener);
  };
}

export function consumeDesktopSidebarTarget(): DesktopSidebarTarget | null {
  const target = pendingSidebarTarget;
  pendingSidebarTarget = null;
  return target;
}
