import { Notification } from '@arco-design/web-react';

type NotificationConfig = Parameters<typeof Notification.success>[0];

const defaults: Partial<NotificationConfig> = {
  duration: 4500,
  position: 'topRight',
};

function resolve(config: NotificationConfig): NotificationConfig {
  return { ...defaults, ...config };
}

/**
 * Unified Notification wrapper (P3-07), mirroring the existing message.ts
 * Toast wrapper so pages do not call Arco Notification with divergent defaults.
 */
export const notification = {
  normal(config: NotificationConfig) {
    return Notification.normal(resolve(config));
  },
  success(config: NotificationConfig) {
    return Notification.success(resolve(config));
  },
  error(config: NotificationConfig) {
    return Notification.error(resolve(config));
  },
  warning(config: NotificationConfig) {
    return Notification.warning(resolve(config));
  },
  info(config: NotificationConfig) {
    return Notification.info(resolve(config));
  },
  clear() {
    return Notification.clear();
  },
  remove(id: string) {
    return Notification.remove(id);
  },
};
