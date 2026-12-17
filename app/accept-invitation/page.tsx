import { AcceptInvitationScreen } from '@flows/accept-invitation/general/components/AcceptInvitationScreen';
import { hasLinkToken } from '@server/link-token';

export default async function AcceptInvitationPage() {
    return <AcceptInvitationScreen hasToken={await hasLinkToken('invite')} />;
}
