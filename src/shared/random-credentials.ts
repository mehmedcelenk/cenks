const ADJECTIVES = [
  'mavi', 'parlak', 'hizli', 'bilge', 'cesur', 'durgun',
  'berrak', 'derin', 'guclu', 'sakin', 'yuce', 'ozgur',
  'yesil', 'altin', 'genc', 'dinamik',
] as const;

const NOUNS = [
  'kartal', 'cinar', 'pusula', 'yildiz', 'bulut', 'deniz',
  'doruk', 'orman', 'irmak', 'gunes', 'kalem', 'hilal',
  'baykus', 'tilki', 'aslan', 'roket',
] as const;

const NUMERIC_PREFIXES = [
  '1453', '1923', '2026', '2468', '1020', '3040', '5060', '7080',
  '1122', '2233', '3344', '4455', '5566', '6677', '7788', '8899',
] as const;

const NUMERIC_SUFFIXES = ['10', '20', '25', '33', '42', '55', '77', '90', '99'] as const;

function pickRandom<T>(list: readonly T[]): T {
  return list[Math.floor(Math.random() * list.length)]!;
}

/** STRICT_USERNAME_RE uyumlu, rastgele ama anlamlı 2 kelimelik kullanıcı adı üretir. */
export function generateMeaningfulUsername(addSuffix = false): string {
  const base = `${pickRandom(ADJECTIVES)}${pickRandom(NOUNS)}`;
  if (!addSuffix) return base;
  const num = Math.floor(10 + Math.random() * 89);
  return `${base}${num}`.slice(0, 24);
}

/** Akılda kalıcı, anlamlı 6 haneli sayısal şifre üretir. */
export function generateMeaningfulPassword(): string {
  return `${pickRandom(NUMERIC_PREFIXES)}${pickRandom(NUMERIC_SUFFIXES)}`;
}
