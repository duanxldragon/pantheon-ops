import { useAuthStore } from '../store/useAuthStore';
import { checkPermission } from '../core/permission/checkPermission';

export const usePermission = () => {
  const userInfo = useAuthStore((state) => state.userInfo);
  const isAdmin = userInfo?.roles?.includes('admin') || false;

  return {
    isAdmin,
    hasPerm: (perm: string) => checkPermission(userInfo, perm),
    hasAnyPerm: (perms: string[]) => perms.some((perm) => checkPermission(userInfo, perm)),
  };
};
