import Link from "next/link";
import { MessageCircle, MapPin } from "lucide-react";
import { Wordmark, InstagramIcon } from "@/components/brand";
import { CONTACT, instagramUrl } from "@/lib/config";
import { CHAT_BUTTON_CLEARANCE } from "@/lib/chat-button";
import { renderMessage, waUrl } from "@/lib/wa-templates";

export function Footer() {
  return (
    <footer className="border-t-2 border-ink bg-pink text-ink no-print">
      <div className={`footer-clearance mx-auto max-w-7xl px-4 pt-14 sm:px-6 lg:px-8 ${CHAT_BUTTON_CLEARANCE}`}>
        <p className="display text-[13vw] leading-[0.85] text-ink/95 md:text-[8.5rem]">
          Your cravings.
          <br />
          <span className="text-pink-deep">Our mission.</span>
        </p>
        <div className="mt-12 grid gap-10 border-t-2 border-ink/15 pt-10 sm:grid-cols-2 lg:grid-cols-4">
          <div>
            <Wordmark className="text-2xl" />
            <p className="mt-3 max-w-xs text-sm text-ink/70">
              Jastip jajanan favorit dari Bandung buat kamu yang lagi jauh. Kamu tinggal pilih, kami yang cariin.
            </p>
          </div>
          <div>
            <p className="kicker mb-4 text-pink-deep">Jelajahi</p>
            <ul className="space-y-2.5 text-sm">
              <li><Link className="hover:text-pink-deep" href="/restaurants">Jelajahi Resto</Link></li>
              <li><Link className="hover:text-pink-deep" href="/jasa-antri">Jasa Antri</Link></li>
              <li><Link className="hover:text-pink-deep" href="/#cara-pesan">Cara Pesan</Link></li>
              <li><Link className="hover:text-pink-deep" href="/#jadwal">Jadwal Jastip</Link></li>
              <li><Link className="hover:text-pink-deep" href="/request">Request Resto</Link></li>
              <li><Link className="hover:text-pink-deep" href="/ulasan">Ulasan Pelanggan</Link></li>
              <li><Link className="hover:text-pink-deep" href="/account/orders">Cek Pesanan</Link></li>
              <li><Link className="hover:text-pink-deep" href="/account">Akun Saya</Link></li>
              <li><Link className="hover:text-pink-deep" href="/ketentuan">Ketentuan Jastip</Link></li>
            </ul>
          </div>
          <div>
            <p className="kicker mb-4 text-pink-deep">Hubungi kami</p>
            <ul className="space-y-2.5 text-sm">
              <li>
                <a className="inline-flex items-center gap-2 hover:text-pink-deep" href={waUrl(renderMessage("c-general", {}))} target="_blank" rel="noreferrer">
                  <MessageCircle className="size-4" /> WhatsApp kami
                </a>
              </li>
              <li>
                <a className="inline-flex items-center gap-2 hover:text-pink-deep" href={instagramUrl(CONTACT.instagram)} target="_blank" rel="noreferrer">
                  <InstagramIcon className="size-4" /> @{CONTACT.instagram}
                </a>
              </li>
              <li>
                <a className="inline-flex items-center gap-2 hover:text-pink-deep" href={instagramUrl(CONTACT.ownerInstagram)} target="_blank" rel="noreferrer">
                  <InstagramIcon className="size-4" /> Owner · @{CONTACT.ownerInstagram}
                </a>
              </li>
              <li className="flex items-center gap-2"><MapPin className="size-4" /> Bandung</li>
            </ul>
          </div>
          <div>
            <p className="kicker mb-4 text-pink-deep">Owner</p>
            <Link href="/admin/login" className="text-sm hover:text-pink-deep">Owner Dashboard →</Link>
          </div>
        </div>
        <div className="mt-12 flex flex-col gap-2 text-xs text-ink/45 sm:flex-row sm:items-center sm:justify-between">
          <div className="space-y-1">
            <p>© 2026 Shop and Bite. Bandung, Indonesia.</p>
            <p className="max-w-xl">Privasi: bukti pembayaran yang kamu upload dicek otomatis dengan bantuan AI (Google Gemini) sebelum diverifikasi admin. Gambar dikecilkan dan metadatanya (termasuk lokasi) dihapus sebelum dikirim.</p>
          </div>
          <a href={instagramUrl(CONTACT.developerCredit)} target="_blank" rel="noreferrer" className="hover:text-ink/80">
            Developed by @{CONTACT.developerCredit}
          </a>
        </div>
      </div>
    </footer>
  );
}
