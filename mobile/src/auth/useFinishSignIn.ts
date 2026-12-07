import { router } from 'expo-router';
import type { SignedIn } from '@/api/auth';
import { ROLE_LABEL } from '@/domain/permissions';
import { normalizeBdPhone } from '@/domain/phone';
import { useI18n } from '@/i18n';
import { useToast } from '@/ui/kit';
import { rememberPhone, useSession } from './session';

/** After the server accepted the sign-in: open the session, remember the number, go home. */
export function useFinishSignIn() {
  const toast = useToast();
  const { t, lang } = useI18n();
  const { signIn } = useSession();
  return async (r: SignedIn, phone: string) => {
    await signIn(r);
    await rememberPhone(normalizeBdPhone(phone) ?? phone);
    toast(t('login.welcome', { name: r.user.name, role: ROLE_LABEL[r.user.role]?.[lang] ?? r.user.role }));
    if (router.canDismiss()) router.dismissAll();
    router.replace('/home');
  };
}
