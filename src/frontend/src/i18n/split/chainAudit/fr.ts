import type en from "./en";

const fr: typeof en = {
  title: "Vérifier la chaîne",
  description:
    "Votre navigateur télécharge tous les blocs, recalcule chaque hachage, vérifie que chaque bloc pointe vers le hachage du précédent, puis vérifie la signature du réseau sur le dernier bloc. Le contrat ne calcule rien ; la vérification ne dépend pas de lui.",
  button: "Vérifier la chaîne",
  running: "Vérification…",
  stop: "Arrêter",
  again: "Vérifier de nouveau",
  phaseCertificate: "Vérification de la signature du réseau…",
  progress: (done: string, total: string) =>
    `${done} blocs vérifiés sur ${total}`,
  ok: (count: string, last: string) =>
    `Chaîne intacte : ${count} blocs vérifiés jusqu'au bloc ${last}. Le hachage du dernier bloc correspond au certificat signé par le réseau.`,
  legacy: (count: string, last: string) =>
    `Les blocs 0 à ${last} (${count} blocs) viennent des versions de test : ancien format, non chaînés, non vérifiés.`,
  legacyLinked:
    "Le premier bloc au format standard pointe vers le hachage du dernier bloc à l'ancien format.",
  legacyUnlinked:
    "Le premier bloc au format standard ne pointe pas vers le hachage du dernier bloc à l'ancien format.",
  failNoCertificate:
    "Le ledger n'a renvoyé aucun certificat du dernier bloc. La chaîne ne peut pas être vérifiée contre la signature du réseau.",
  failCertificate: (detail: string) =>
    `La signature du réseau sur le certificat du dernier bloc est invalide. Détails : ${detail}`,
  failCertifiedData:
    "Le certificat signé par le réseau ne correspond pas au dernier bloc servi par le ledger.",
  failBlockMissing: (index: string) =>
    `Le bloc ${index} n'a pas été renvoyé par le ledger.`,
  failArchived: (index: string) =>
    `Le bloc ${index} est dans une archive ; cette vérification lit seulement le ledger lui-même.`,
  failBrokenLink: (index: string) =>
    `Chaîne rompue au bloc ${index} : il ne pointe pas vers le hachage du bloc précédent.`,
  failTip: (index: string) =>
    `Le hachage du bloc ${index} ne correspond pas au certificat signé par le réseau.`,
  failNetwork: (detail: string) =>
    `La vérification s'est arrêtée avant la fin. Détails : ${detail}`,
  expectedFound: (expected: string, found: string) =>
    `Attendu ${expected}, trouvé ${found}.`,
};

export default fr;
