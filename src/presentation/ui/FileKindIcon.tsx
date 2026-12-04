import {
  File,
  FileArchive,
  FileAudio,
  FileImage,
  FileText,
  FileVideo,
} from "lucide-react";
import { getFileIconKind } from "./compactFormat";

type FileKindIconProps = {
  mimeType: string | null;
  fileName: string | null;
  className?: string;
};

/**
 * Renders a semantic lucide file icon based on MIME type and filename extension.
 */
export function FileKindIcon({
  mimeType,
  fileName,
  className = "h-5 w-5",
}: FileKindIconProps) {
  const kind = getFileIconKind(mimeType, fileName);

  switch (kind) {
    case "image":
      return <FileImage className={className} strokeWidth={1.6} aria-hidden="true" />;
    case "video":
      return <FileVideo className={className} strokeWidth={1.6} aria-hidden="true" />;
    case "audio":
      return <FileAudio className={className} strokeWidth={1.6} aria-hidden="true" />;
    case "archive":
      return <FileArchive className={className} strokeWidth={1.6} aria-hidden="true" />;
    case "document":
      return <FileText className={className} strokeWidth={1.6} aria-hidden="true" />;
    default:
      return <File className={className} strokeWidth={1.6} aria-hidden="true" />;
  }
}
