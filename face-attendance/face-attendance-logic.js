export const REQUIRED_FACE_DESCRIPTORS = 5;

export function isEnrollmentComplete(descriptors) {
  return Array.isArray(descriptors) && descriptors.length === REQUIRED_FACE_DESCRIPTORS;
}
