// Typy importów Vite z sufiksem ?raw (np. plik VERSION w korzeniu projektu).
declare module "*?raw" {
  const content: string;
  export default content;
}
