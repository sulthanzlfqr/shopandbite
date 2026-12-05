export const CONTACT = {
  whatsapp: "6285111337566",
  whatsappDisplay: "+62 851-1133-7566",
  instagram: "shopandbite",
  ownerInstagram: "pujeeth._",
  developerCredit: "_hibob67",
};

export const instagramUrl = (handle: string) => `https://instagram.com/${handle}`;

export const COURIER_FEE = 25000;

export type EwalletOption = { code: string; name: string; color: string; textColor: string; account: string; accountName: string };
export type BankOption = { code: string; name: string; color: string; textColor: string; accountNumber: string; accountName: string };

export const EWALLETS: EwalletOption[] = [
  { code: "gopay", name: "GoPay", color: "#00AED6", textColor: "#FFFFFF", account: "08xx-xxxx-xxxx", accountName: "Shop and Bite" },
  { code: "ovo", name: "OVO", color: "#4C3494", textColor: "#FFFFFF", account: "08xx-xxxx-xxxx", accountName: "Shop and Bite" },
  { code: "dana", name: "DANA", color: "#118EEA", textColor: "#FFFFFF", account: "08xx-xxxx-xxxx", accountName: "Shop and Bite" },
  { code: "shopeepay", name: "ShopeePay", color: "#EE4D2D", textColor: "#FFFFFF", account: "08xx-xxxx-xxxx", accountName: "Shop and Bite" },
];

export const BANKS: BankOption[] = [
  { code: "bca", name: "BCA", color: "#0060AF", textColor: "#FFFFFF", accountNumber: "000-000-0000", accountName: "Shop and Bite" },
  { code: "mandiri", name: "Mandiri", color: "#003D79", textColor: "#FFC627", accountNumber: "000-00-0000000-0", accountName: "Shop and Bite" },
  { code: "bri", name: "BRI", color: "#00529C", textColor: "#FFFFFF", accountNumber: "0000-00-000000-00-0", accountName: "Shop and Bite" },
];
