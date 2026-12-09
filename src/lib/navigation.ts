export type NavItem = { href: string; label: string; short: string };

export const NAV = {
  home: { href: "/", label: "Beranda", short: "Beranda" },
  restaurants: { href: "/restaurants", label: "Jelajahi Resto", short: "Resto" },
  antri: { href: "/jasa-antri", label: "Jasa Antri", short: "Antri" },
  howTo: { href: "/#cara-pesan", label: "Cara Pesan", short: "Cara Pesan" },
  schedule: { href: "/#jadwal", label: "Jadwal Jastip", short: "Jadwal" },
  request: { href: "/request", label: "Request Resto", short: "Request" },
  reviews: { href: "/ulasan", label: "Ulasan Pelanggan", short: "Ulasan" },
  orders: { href: "/account/orders", label: "Pesanan Saya", short: "Pesanan" },
  track: { href: "/track", label: "Lacak Pesanan", short: "Lacak" },
  account: { href: "/account", label: "Akun Saya", short: "Akun" },
  cart: { href: "/cart", label: "Keranjang", short: "Keranjang" },
  terms: { href: "/ketentuan", label: "Ketentuan Jastip", short: "Ketentuan" },
} satisfies Record<string, NavItem>;

export const HEADER_NAV: NavItem[] = [NAV.home, NAV.restaurants, NAV.antri, NAV.howTo, NAV.request, NAV.orders];

export const FOOTER_NAV: NavItem[] = [NAV.restaurants, NAV.antri, NAV.howTo, NAV.schedule, NAV.request, NAV.reviews, NAV.orders, NAV.track, NAV.account, NAV.terms];

export function menuNumber(index: number) {
  return String(index + 1).padStart(2, "0");
}
