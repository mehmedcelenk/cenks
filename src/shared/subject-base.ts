/** Ders kodunu kök branşa indirger (örn. TYT_MAT -> MAT, AYT_EDB -> TDE). */
export function getBaseSubject(subject: string): string {
  if (!subject) return '';
  if (subject.includes('_')) {
    const tail = subject.split('_').pop() || subject;
    if (tail === 'EDB') return 'TDE';
    if (tail === 'TAR1' || tail === 'TAR2') return 'TAR';
    if (tail === 'COG1' || tail === 'COG2') return 'COG';
    return tail;
  }
  return subject;
}
