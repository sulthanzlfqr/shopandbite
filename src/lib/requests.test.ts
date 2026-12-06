import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { mergeVotes, normalizeInstagram, parseRequestInput, requestIdFor, sortRequests, toggleVote } from "./requests";
import type { RequestStatus } from "./types";

class VoteStore {
  votes = new Map<string, Set<string>>();
  counts = new Map<string, number>();

  toggle(requestId: string, uid: string) {
    const set = this.votes.get(requestId) ?? new Set<string>();
    const next = toggleVote({ voted: set.has(uid), voteCount: this.counts.get(requestId) ?? 0 });
    if (next.voted) set.add(uid);
    else set.delete(uid);
    this.votes.set(requestId, set);
    this.counts.set(requestId, next.voteCount);
    return next;
  }

  merge(source: string, target: string) {
    const merged = mergeVotes(Array.from(this.votes.get(source) ?? []), Array.from(this.votes.get(target) ?? []));
    const set = this.votes.get(target) ?? new Set<string>();
    for (const uid of merged.add) set.add(uid);
    this.votes.set(target, set);
    this.counts.set(target, merged.total);
    this.votes.delete(source);
    this.counts.delete(source);
    return merged;
  }
}

describe("request resto: vote", () => {
  it("vote dari user yang sama gak bisa dobel, dan bisa dibatalin", () => {
    const store = new VoteStore();
    assert.deepEqual(store.toggle("r1", "u1"), { voted: true, voteCount: 1 });
    assert.deepEqual(store.toggle("r1", "u2"), { voted: true, voteCount: 2 });
    assert.deepEqual(store.toggle("r1", "u1"), { voted: false, voteCount: 1 });
    assert.deepEqual(store.toggle("r1", "u1"), { voted: true, voteCount: 2 });
    assert.equal(store.votes.get("r1")?.size, store.counts.get("r1"));
  });

  it("jumlah vote gak bisa minus", () => {
    assert.deepEqual(toggleVote({ voted: true, voteCount: 0 }), { voted: false, voteCount: 0 });
  });

  it("gabung duplikat: vote dijumlah tanpa ngitung user yang sama dua kali", () => {
    const store = new VoteStore();
    for (const uid of ["u1", "u2", "u3"]) store.toggle("a", uid);
    for (const uid of ["u2", "u4"]) store.toggle("b", uid);
    const merged = store.merge("a", "b");
    assert.deepEqual(merged.add.sort(), ["u1", "u3"]);
    assert.equal(merged.total, 4);
    assert.equal(store.counts.get("b"), 4);
    assert.equal(store.votes.get("b")?.size, 4);
    assert.equal(store.votes.has("a"), false);
  });

  it("gabung pakai daftar uid yang dobel tetap aman", () => {
    assert.deepEqual(mergeVotes(["u1", "u1", "u2"], ["u2"]), { add: ["u1"], total: 2 });
    assert.deepEqual(mergeVotes([], []), { add: [], total: 0 });
  });
});

describe("request resto: input", () => {
  it("username IG dinormalisasi buat cek duplikat", () => {
    assert.equal(normalizeInstagram("@RotiMacan"), "rotimacan");
    assert.equal(normalizeInstagram("https://www.instagram.com/roti.macan/?hl=id"), "roti.macan");
    assert.equal(normalizeInstagram("instagram.com/roti_macan"), "roti_macan");
    assert.equal(normalizeInstagram("  @@roti  "), "roti");
    assert.equal(normalizeInstagram("roti macan"), null);
    assert.equal(normalizeInstagram(".roti"), null);
    assert.equal(normalizeInstagram("roti..macan"), null);
    assert.equal(requestIdFor("roti.macan"), requestIdFor(normalizeInstagram("@Roti.Macan")!));
    assert.notEqual(requestIdFor("roti.macan"), requestIdFor("roti_macan"));
  });

  it("form request divalidasi", () => {
    const ok = parseRequestInput({ name: " Roti  Macan ", instagram: "@RotiMacan" });
    assert.deepEqual(ok, { name: "Roti Macan", instagram: "rotimacan", menu: "", reason: "" });
    assert.ok("error" in parseRequestInput({ name: "R", instagram: "roti" }));
    assert.ok("error" in parseRequestInput({ name: "Roti", instagram: "" }));
    assert.ok("error" in parseRequestInput({ name: "Roti", instagram: "roti", reason: "x".repeat(301) }));
  });

  it("urutan: vote terbanyak duluan, yang ditolak paling bawah", () => {
    const row = (id: string, voteCount: number, status: RequestStatus, createdAt = "2026-12-01T10:00") => ({ id, voteCount, status, createdAt });
    const sorted = sortRequests([row("a", 2, "published"), row("b", 9, "rejected"), row("c", 5, "planned"), row("d", 5, "published", "2026-11-30T10:00")]);
    assert.deepEqual(sorted.map((r) => r.id), ["d", "c", "a", "b"]);
  });
});
