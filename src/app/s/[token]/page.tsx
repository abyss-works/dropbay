import type { Metadata } from "next";
import { formatBytes } from "@/features/clipboard/model/formatters";
import { PublicShareView } from "@/presentation/views/PublicShareView";
import { getPublicLinkShareMeta } from "@/server/usecases/shares";

export const dynamic = "force-dynamic";

type PublicSharePageProps = {
  params: Promise<{ token: string }>;
};

export async function generateMetadata({
  params,
}: PublicSharePageProps): Promise<Metadata> {
  const { token } = await params;
  const meta = await getPublicLinkShareMeta(token);

  if (meta.status !== "active") {
    const title = "dropbay · 만료되거나 없는 링크";
    const description = "요청한 공유 링크를 사용할 수 없습니다.";
    return {
      title,
      description,
      openGraph: { title, description },
    };
  }

  if (meta.requiresPin) {
    const title = "dropbay · PIN으로 보호된 공유";
    const description = "PIN을 입력하여 공유된 항목을 확인하세요.";
    return {
      title,
      description,
      openGraph: { title, description },
    };
  }

  if (meta.kind === "text") {
    const title = "dropbay · 텍스트 공유";
    const description = "공유된 텍스트를 확인하고 복사하세요.";
    return {
      title,
      description,
      openGraph: { title, description },
    };
  }

  const fileLabel = meta.fileName ?? "파일 공유";
  const sizeLabel = meta.sizeBytes !== null ? formatBytes(meta.sizeBytes) : "";
  const title = `dropbay · ${fileLabel}`;
  const description = sizeLabel
    ? `파일 크기 ${sizeLabel} · dropbay에서 다운로드`
    : "dropbay에서 공유된 파일을 다운로드하세요.";

  return {
    title,
    description,
    openGraph: { title, description },
  };
}

export default async function PublicSharePage({ params }: PublicSharePageProps) {
  const { token } = await params;
  const meta = await getPublicLinkShareMeta(token);
  return <PublicShareView token={token} initialMeta={meta} />;
}
