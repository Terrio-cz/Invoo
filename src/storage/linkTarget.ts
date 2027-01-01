import type { DriveFile } from './driveFile';
import type { FileAccess } from './syncSteps';

/** What the data can be linked to: a file on the disk (`kind` is `file`), or the file on Google Drive. */
export type LinkTarget = FileSystemFileHandle | DriveFile;

/** Reaches each target its own way. */
export function linkTargetAccess(
  file: FileAccess<FileSystemFileHandle>,
  drive: FileAccess<DriveFile>,
): FileAccess<LinkTarget> {
  return {
    permission: (target) => (target.kind === 'drive' ? drive.permission(target) : file.permission(target)),
    read: (target) => (target.kind === 'drive' ? drive.read(target) : file.read(target)),
    replace: (target, text, expected) =>
      target.kind === 'drive' ? drive.replace(target, text, expected) : file.replace(target, text, expected),
    // Each knows its own errors, and takes the other's for an unknown one.
    problem: (error) => (error instanceof DOMException ? file.problem(error) : drive.problem(error)),
    follow: async (target) => (target.kind === 'drive' ? ((await drive.follow?.(target)) ?? target) : target),
  };
}
