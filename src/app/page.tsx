import { ClipboardWorkspaceView } from "@/presentation/views/ClipboardWorkspaceView";
import { HomeShellView } from "@/presentation/views/HomeShellView";
import {
  getServerSession,
  isDevAuthEnabled,
  isGoogleAuthEnabled,
} from "@/server/auth/session";

export const dynamic = "force-dynamic";

export default async function HomePage() {
  const session = await getServerSession();
  if (session) {
    return (
      <ClipboardWorkspaceView
        userEmail={session.user.email}
        userName={session.user.name}
      />
    );
  }

  return (
    <HomeShellView
      googleAuthEnabled={isGoogleAuthEnabled()}
      devAuthEnabled={isDevAuthEnabled()}
    />
  );
}
