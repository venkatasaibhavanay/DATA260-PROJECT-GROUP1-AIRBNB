// Only trim the known local QA tag. Stored titles and edit forms retain the original.
export function listingTitle(title) {
  return typeof title === 'string' ? title.replace(/\s+\(local smoke [a-f\d]{10}\)$/i, '') : title
}
