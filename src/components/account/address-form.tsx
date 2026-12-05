"use client";

import { useState } from "react";
import { Briefcase, Building2, Home, MapPin, Pencil, Star, Trash2 } from "lucide-react";
import { Modal } from "@/components/modal";
import { cn, normalizePhone } from "@/lib/format";
import type { Address } from "@/lib/types";

const PRESETS = [
  { label: "Rumah", icon: Home },
  { label: "Kantor", icon: Briefcase },
  { label: "Kos", icon: Building2 },
];

export function LabelIcon({ label, className }: { label: string; className?: string }) {
  const key = label.toLowerCase();
  if (key === "rumah") return <Home className={className} />;
  if (key === "kantor") return <Briefcase className={className} />;
  if (key === "kos") return <Building2 className={className} />;
  return <MapPin className={className} />;
}

export function blankAddress(name = "", phone = ""): Address {
  return { id: "", label: "Rumah", recipientName: name, phone, address: "", province: "", city: "", district: "", postalCode: "", instructions: "", isDefault: false };
}

export function formatAddress(a: Address) {
  return [a.address, a.district, `${a.city}, ${a.province}`, a.postalCode].filter(Boolean).join(", ");
}

export function AddressForm({ initial, onClose, onSave }: { initial: Address; onClose: () => void; onSave: (a: Address) => void }) {
  const [form, setForm] = useState<Address>(initial);
  const [custom, setCustom] = useState(!PRESETS.some((p) => p.label === initial.label));
  const [errors, setErrors] = useState<Record<string, string>>({});
  const set = <K extends keyof Address>(k: K, v: Address[K]) => setForm((f) => ({ ...f, [k]: v }));

  const submit = () => {
    const e: Record<string, string> = {};
    if (!form.label.trim()) e.label = "Kasih nama alamatnya ya";
    if (form.recipientName.trim().length < 2) e.recipientName = "Nama penerima minimal 2 karakter";
    if (!/^628\d{8,12}$/.test(normalizePhone(form.phone))) e.phone = "Nomor HP belum valid, contoh 0812xxxxxxx";
    if (form.address.trim().length < 10) e.address = "Alamat lengkap minimal 10 karakter";
    if (form.province.trim().length < 3) e.province = "Provinsi wajib diisi";
    if (form.city.trim().length < 3) e.city = "Kota/kabupaten wajib diisi";
    if (form.district.trim().length < 3) e.district = "Kecamatan wajib diisi";
    if (!/^\d{5}$/.test(form.postalCode.trim())) e.postalCode = "Kode pos 5 angka";
    setErrors(e);
    if (Object.keys(e).length) return;
    onSave({
      ...form,
      label: form.label.trim(),
      recipientName: form.recipientName.trim(),
      phone: normalizePhone(form.phone),
      address: form.address.trim(),
      province: form.province.trim(),
      city: form.city.trim(),
      district: form.district.trim(),
      postalCode: form.postalCode.trim(),
      instructions: form.instructions?.trim(),
    });
  };

  const err = (k: string) => errors[k] && <p className="mt-1 text-xs font-medium text-red-700">{errors[k]}</p>;
  const field = (k: keyof Address, label: string, props: React.InputHTMLAttributes<HTMLInputElement> = {}) => (
    <div>
      <label className="label" htmlFor={`af-${k}`}>{label}</label>
      <input id={`af-${k}`} className="input" value={String(form[k] ?? "")} onChange={(e) => set(k, e.target.value as never)} aria-invalid={!!errors[k]} {...props} />
      {err(k)}
    </div>
  );

  return (
    <Modal
      open
      onClose={onClose}
      title={initial.id ? "Ubah alamat" : "Tambah alamat"}
      footer={
        <div className="flex justify-end gap-2">
          <button type="button" className="btn-ghost btn-sm min-h-11" onClick={onClose}>Batal</button>
          <button type="button" className="btn-primary btn-sm min-h-11" onClick={submit}>Simpan alamat</button>
        </div>
      }
    >
      <div className="space-y-4">
        <div>
          <p className="label">Simpan sebagai</p>
          <div className="flex flex-wrap gap-2">
            {PRESETS.map((p) => (
              <button
                key={p.label}
                type="button"
                onClick={() => { setCustom(false); set("label", p.label); }}
                className={cn("inline-flex min-h-11 items-center gap-1.5 rounded-full border-2 border-ink px-4 text-sm font-semibold", !custom && form.label === p.label ? "bg-pink text-ink" : "bg-paper")}
              >
                <p.icon className="size-4" /> {p.label}
              </button>
            ))}
            <button type="button" onClick={() => { setCustom(true); set("label", custom ? form.label : ""); }} className={cn("inline-flex min-h-11 items-center gap-1.5 rounded-full border-2 border-ink px-4 text-sm font-semibold", custom ? "bg-pink text-ink" : "bg-paper")}>
              <MapPin className="size-4" /> Lainnya
            </button>
          </div>
          {custom && <input className="input mt-2" placeholder="Contoh: Rumah Mama" value={form.label} onChange={(e) => set("label", e.target.value)} aria-label="Nama alamat" maxLength={24} />}
          {err("label")}
        </div>
        <div className="grid gap-4 sm:grid-cols-2">
          {field("recipientName", "Nama penerima", { autoComplete: "name" })}
          {field("phone", "Nomor HP penerima", { inputMode: "tel", autoComplete: "tel", placeholder: "0812 3456 7890" })}
        </div>
        <div>
          <label className="label" htmlFor="af-address">Alamat lengkap</label>
          <textarea id="af-address" rows={3} className="input py-3" value={form.address} onChange={(e) => set("address", e.target.value)} placeholder="Nama jalan, nomor rumah, RT/RW, patokan" aria-invalid={!!errors.address} />
          {err("address")}
        </div>
        <div className="grid gap-4 sm:grid-cols-2">
          {field("province", "Provinsi", { placeholder: "Jawa Barat" })}
          {field("city", "Kota / Kabupaten", { placeholder: "Kota Bekasi" })}
          {field("district", "Kecamatan", { placeholder: "Bekasi Selatan" })}
          {field("postalCode", "Kode pos", { inputMode: "numeric", maxLength: 5, placeholder: "17141" })}
        </div>
        <div>
          <label className="label" htmlFor="af-instructions">Catatan buat kurir (opsional)</label>
          <input id="af-instructions" className="input" value={form.instructions ?? ""} onChange={(e) => set("instructions", e.target.value)} placeholder="Pagar hitam, titip satpam, dll." maxLength={120} />
        </div>
        <label className="flex min-h-12 cursor-pointer items-center gap-3 rounded-md border-2 border-ink bg-paper px-4 text-sm font-semibold">
          <input type="checkbox" className="size-5 accent-[#F28AB8]" checked={form.isDefault} onChange={(e) => set("isDefault", e.target.checked)} />
          Jadikan alamat utama
        </label>
      </div>
    </Modal>
  );
}

export function AddressCard({
  address,
  selected,
  onSelect,
  onEdit,
  onDelete,
  onDefault,
}: {
  address: Address;
  selected?: boolean;
  onSelect?: () => void;
  onEdit?: () => void;
  onDelete?: () => void;
  onDefault?: () => void;
}) {
  const body = (
    <>
      <div className="flex items-start justify-between gap-3">
        <p className="flex items-center gap-2 font-display font-bold">
          <LabelIcon label={address.label} className="size-4 text-pink-deep" /> {address.label}
          {address.isDefault && <span className="rounded-full bg-green px-2 py-0.5 text-[10px] font-bold text-ink uppercase">Utama</span>}
        </p>
        {onSelect && (
          <span className={cn("grid size-6 shrink-0 place-items-center rounded-full border-2 border-ink", selected ? "bg-pink-deep" : "bg-paper")}>
            {selected && <span className="size-2 rounded-full bg-white" />}
          </span>
        )}
      </div>
      <p className="mt-2 text-sm font-semibold">{address.recipientName} · +{address.phone}</p>
      <p className="mt-0.5 text-sm text-ink/70">{formatAddress(address)}</p>
      {address.instructions && <p className="mt-1 text-xs text-ink/55">Catatan: {address.instructions}</p>}
    </>
  );

  return (
    <div className={cn("rounded-xl border-2 border-ink p-4 transition", selected ? "bg-pink-soft shadow-hard-pink" : "bg-paper")}>
      {onSelect ? (
        <button type="button" onClick={onSelect} className="block w-full text-left" aria-pressed={selected}>
          {body}
        </button>
      ) : (
        body
      )}
      {(onEdit || onDelete || onDefault) && (
        <div className="mt-3 flex flex-wrap gap-2 border-t-2 border-dashed border-ink/25 pt-3">
          {onEdit && (
            <button type="button" onClick={onEdit} className="inline-flex min-h-10 items-center gap-1.5 rounded-md border-2 border-ink bg-paper px-3 text-xs font-bold">
              <Pencil className="size-3.5" /> Ubah
            </button>
          )}
          {onDefault && !address.isDefault && (
            <button type="button" onClick={onDefault} className="inline-flex min-h-10 items-center gap-1.5 rounded-md border-2 border-ink bg-paper px-3 text-xs font-bold">
              <Star className="size-3.5" /> Jadikan utama
            </button>
          )}
          {onDelete && (
            <button type="button" onClick={onDelete} className="inline-flex min-h-10 items-center gap-1.5 rounded-md border-2 border-ink bg-paper px-3 text-xs font-bold hover:bg-red-50">
              <Trash2 className="size-3.5" /> Hapus
            </button>
          )}
        </div>
      )}
    </div>
  );
}
