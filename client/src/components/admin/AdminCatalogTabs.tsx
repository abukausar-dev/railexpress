"use client";

import { useState } from "react";
import { Loader2, Pencil, Plus, X } from "lucide-react";
import { useToast } from "@/components/ToastProvider";
import {
  createAdminStation,
  createAdminTrain,
  updateAdminStation,
  updateAdminTrain,
} from "@/lib/adminApi";
import type { AdminStationDto, AdminTrainDto } from "@/types/admin";

export function AdminStationsPanel({
  stations,
  onRefresh,
}: {
  stations: AdminStationDto[];
  onRefresh: () => Promise<void>;
}) {
  const toast = useToast();
  const [code, setCode] = useState("");
  const [name, setName] = useState("");
  const [city, setCity] = useState("");
  const [division, setDivision] = useState("");
  const [saving, setSaving] = useState(false);

  async function handleCreate(e: React.FormEvent) {
    e.preventDefault();
    setSaving(true);
    try {
      const res = await createAdminStation({ code, name, city, division });
      if (!res.success) {
        toast.error("Station creation failed", res.error.message);
        return;
      }
      toast.success(`Station ${res.data.station.code} added`, res.data.station.name);
      setCode("");
      setName("");
      setCity("");
      setDivision("");
      await onRefresh();
    } catch {
      toast.error("Station creation failed", "Network error.");
    } finally {
      setSaving(false);
    }
  }

  async function handleToggleActive(station: AdminStationDto) {
    const res = await updateAdminStation(station.id, { active: !station.active });
    if (!res.success) {
      toast.error("Update failed", res.error.message);
      return;
    }
    toast.info(
      `Station ${station.code} ${res.data.station.active ? "activated" : "deactivated"}`,
    );
    await onRefresh();
  }

  return (
    <div className="space-y-6">
      <form
        onSubmit={(e) => void handleCreate(e)}
        className="surface-card grid grid-cols-1 gap-3 rounded-3xl p-5 sm:grid-cols-5 sm:items-end"
      >
        <div>
          <label className="mb-1 block text-[11px] font-semibold uppercase text-slate-500 dark:text-slate-400">
            Code
          </label>
          <input
            value={code}
            onChange={(e) => setCode(e.target.value.toUpperCase())}
            placeholder="CTG"
            maxLength={6}
            required
            className="rail-input font-mono w-full rounded-xl px-3 py-2 text-xs uppercase"
          />
        </div>
        <div>
          <label className="mb-1 block text-[11px] font-semibold uppercase text-slate-500 dark:text-slate-400">
            Station Name
          </label>
          <input
            value={name}
            onChange={(e) => setName(e.target.value)}
            placeholder="Mymensingh Junction"
            required
            className="rail-input w-full rounded-xl px-3 py-2 text-xs"
          />
        </div>
        <div>
          <label className="mb-1 block text-[11px] font-semibold uppercase text-slate-500 dark:text-slate-400">
            City
          </label>
          <input
            value={city}
            onChange={(e) => setCity(e.target.value)}
            placeholder="Mymensingh"
            required
            className="rail-input w-full rounded-xl px-3 py-2 text-xs"
          />
        </div>
        <div>
          <label className="mb-1 block text-[11px] font-semibold uppercase text-slate-500 dark:text-slate-400">
            Division
          </label>
          <input
            value={division}
            onChange={(e) => setDivision(e.target.value)}
            placeholder="Mymensingh"
            required
            className="rail-input w-full rounded-xl px-3 py-2 text-xs"
          />
        </div>
        <button
          type="submit"
          disabled={saving}
          className="inline-flex items-center justify-center gap-1.5 rounded-xl bg-emerald-600 px-4 py-2 text-xs font-semibold text-white hover:bg-emerald-500 disabled:opacity-50 dark:bg-emerald-500 dark:text-slate-950"
        >
          {saving ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Plus className="h-3.5 w-3.5" />}
          Add Station
        </button>
      </form>

      <div className="surface-card overflow-hidden rounded-3xl">
        <table className="w-full text-left text-xs">
          <thead className="border-b border-slate-200/80 bg-slate-50/80 text-[11px] font-bold uppercase text-slate-500 dark:border-white/10 dark:bg-white/5 dark:text-slate-400">
            <tr>
              <th className="px-4 py-3">Code</th>
              <th className="px-4 py-3">Name</th>
              <th className="px-4 py-3">City / Division</th>
              <th className="px-4 py-3">Status</th>
              <th className="px-4 py-3 text-right">Action</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-200/70 dark:divide-white/10">
            {stations.map((s) => (
              <tr key={s.id}>
                <td className="font-mono px-4 py-3 font-bold text-emerald-700 dark:text-emerald-300">
                  {s.code}
                </td>
                <td className="px-4 py-3 font-semibold text-slate-900 dark:text-white">
                  {s.name}
                </td>
                <td className="px-4 py-3 text-slate-600 dark:text-slate-300">
                  {s.city}, {s.division}
                </td>
                <td className="px-4 py-3">
                  <span
                    className={`rounded-full px-2.5 py-0.5 text-[11px] font-bold ${
                      s.active
                        ? "bg-emerald-500/12 text-emerald-700 dark:text-emerald-300"
                        : "bg-slate-200 text-slate-600 dark:bg-white/10 dark:text-slate-400"
                    }`}
                  >
                    {s.active ? "ACTIVE" : "INACTIVE"}
                  </span>
                </td>
                <td className="px-4 py-3 text-right">
                  <button
                    type="button"
                    onClick={() => void handleToggleActive(s)}
                    className="rounded-xl border border-slate-200 px-3 py-1.5 text-xs font-semibold text-slate-700 hover:border-emerald-500/40 dark:border-white/15 dark:text-slate-200"
                  >
                    {s.active ? "Deactivate" : "Activate"}
                  </button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}

export function AdminTrainsPanel({
  trains,
  stations,
  onRefresh,
}: {
  trains: AdminTrainDto[];
  stations: AdminStationDto[];
  onRefresh: () => Promise<void>;
}) {
  const toast = useToast();
  const [trainNumber, setTrainNumber] = useState("");
  const [name, setName] = useState("");
  const [fromCode, setFromCode] = useState("DAC");
  const [toCode, setToCode] = useState("CGP");
  const [departureHHMM, setDepartureHHMM] = useState("08:30");
  const [durationMin, setDurationMin] = useState(320);
  const [distanceKm, setDistanceKm] = useState(320);
  const [saving, setSaving] = useState(false);
  const [editingTrain, setEditingTrain] = useState<AdminTrainDto | null>(null);
  const [editDep, setEditDep] = useState("07:00");
  const [editRates, setEditRates] = useState({
    AC_BERTH: 4.5,
    AC_CHAIR: 3.1,
    FIRST_CHAIR: 2.6,
    SHOVAN_CHAIR: 1.5,
  });
  const [savingEdit, setSavingEdit] = useState(false);

  function openEditTrain(train: AdminTrainDto) {
    setEditingTrain(train);
    setEditDep(train.departureTimeHHMM);
    setEditRates({ ...train.ratePerKm });
  }

  async function handleSaveTrainEdit(e: React.FormEvent) {
    e.preventDefault();
    if (!editingTrain) return;
    setSavingEdit(true);
    try {
      const res = await updateAdminTrain(editingTrain.id, {
        departureTimeHHMM: editDep,
        ratePerKm: editRates,
      });
      if (!res.success) {
        toast.error("Train update failed", res.error.message);
        return;
      }
      toast.success(
        `Train #${editingTrain.trainNumber} updated`,
        `Departure ${editDep} BST & per-km fares saved.`,
      );
      setEditingTrain(null);
      await onRefresh();
    } catch {
      toast.error("Network error", "Unable to update train.");
    } finally {
      setSavingEdit(false);
    }
  }

  async function handleCreateTrain(e: React.FormEvent) {
    e.preventDefault();
    if (fromCode === toCode) {
      toast.warning("Select distinct stations", "Origin and destination must differ.");
      return;
    }
    setSaving(true);
    try {
      const res = await createAdminTrain({
        trainNumber,
        name,
        runningDays: [0, 1, 2, 3, 4, 5, 6],
        departureTimeHHMM: departureHHMM,
        stops: [
          { stationCode: fromCode, arrivalOffsetMin: 0, departureOffsetMin: 0, distanceKm: 0 },
          {
            stationCode: toCode,
            arrivalOffsetMin: Number(durationMin),
            departureOffsetMin: Number(durationMin),
            distanceKm: Number(distanceKm),
          },
        ],
        coaches: [
          { coachCode: "KA", seatClass: "AC_BERTH", rows: 6, cols: 4 },
          { coachCode: "KHA", seatClass: "AC_CHAIR", rows: 10, cols: 4 },
        ],
        ratePerKm: { AC_BERTH: 4.2, AC_CHAIR: 2.6, FIRST_CHAIR: 1.9, SHOVAN_CHAIR: 1.25 },
      });
      if (!res.success) {
        toast.error("Train creation failed", res.error.message);
        return;
      }
      toast.success(`Train #${res.data.train.trainNumber} created`, res.data.train.name);
      setTrainNumber("");
      setName("");
      await onRefresh();
    } catch {
      toast.error("Train creation failed", "Network error.");
    } finally {
      setSaving(false);
    }
  }

  async function handleToggleTrain(train: AdminTrainDto) {
    const res = await updateAdminTrain(train.id, { active: !train.active });
    if (!res.success) {
      toast.error("Train update failed", res.error.message);
      return;
    }
    toast.info(
      `Train #${train.trainNumber} ${res.data.train.active ? "activated" : "paused"}`,
    );
    await onRefresh();
  }

  return (
    <div className="space-y-6">
      <form
        onSubmit={(e) => void handleCreateTrain(e)}
        className="surface-card grid grid-cols-1 gap-3 rounded-3xl p-5 sm:grid-cols-6 sm:items-end"
      >
        <div>
          <label className="mb-1 block text-[11px] font-semibold uppercase text-slate-500 dark:text-slate-400">
            Train #
          </label>
          <input
            value={trainNumber}
            onChange={(e) => setTrainNumber(e.target.value)}
            placeholder="788"
            required
            className="rail-input font-mono w-full rounded-xl px-3 py-2 text-xs"
          />
        </div>
        <div className="sm:col-span-2">
          <label className="mb-1 block text-[11px] font-semibold uppercase text-slate-500 dark:text-slate-400">
            Train Name
          </label>
          <input
            value={name}
            onChange={(e) => setName(e.target.value)}
            placeholder="Sonar Bangla Express"
            required
            className="rail-input w-full rounded-xl px-3 py-2 text-xs"
          />
        </div>
        <div>
          <label className="mb-1 block text-[11px] font-semibold uppercase text-slate-500 dark:text-slate-400">
            Origin
          </label>
          <select
            value={fromCode}
            onChange={(e) => setFromCode(e.target.value)}
            className="rail-input w-full rounded-xl px-3 py-2 text-xs"
          >
            {stations.map((s) => (
              <option key={s.code} value={s.code}>
                {s.code} ({s.name})
              </option>
            ))}
          </select>
        </div>
        <div>
          <label className="mb-1 block text-[11px] font-semibold uppercase text-slate-500 dark:text-slate-400">
            Destination
          </label>
          <select
            value={toCode}
            onChange={(e) => setToCode(e.target.value)}
            className="rail-input w-full rounded-xl px-3 py-2 text-xs"
          >
            {stations.map((s) => (
              <option key={s.code} value={s.code}>
                {s.code} ({s.name})
              </option>
            ))}
          </select>
        </div>
        <div>
          <label className="mb-1 block text-[11px] font-semibold uppercase text-slate-500 dark:text-slate-400">
            Dep (BST)
          </label>
          <input
            type="time"
            value={departureHHMM}
            onChange={(e) => setDepartureHHMM(e.target.value)}
            className="rail-input font-mono w-full rounded-xl px-3 py-2 text-xs"
            required
          />
        </div>
        <div>
          <label className="mb-1 block text-[11px] font-semibold uppercase text-slate-500 dark:text-slate-400">
            Duration (min)
          </label>
          <input
            type="number"
            min={30}
            value={durationMin}
            onChange={(e) => setDurationMin(Number(e.target.value))}
            className="rail-input font-mono w-full rounded-xl px-3 py-2 text-xs"
            required
          />
        </div>
        <div>
          <label className="mb-1 block text-[11px] font-semibold uppercase text-slate-500 dark:text-slate-400">
            Distance (km)
          </label>
          <input
            type="number"
            min={20}
            value={distanceKm}
            onChange={(e) => setDistanceKm(Number(e.target.value))}
            className="rail-input font-mono w-full rounded-xl px-3 py-2 text-xs"
            required
          />
        </div>
        <button
          type="submit"
          disabled={saving}
          className="inline-flex items-center justify-center gap-1.5 rounded-xl bg-emerald-600 px-4 py-2 text-xs font-semibold text-white hover:bg-emerald-500 disabled:opacity-50 dark:bg-emerald-500 dark:text-slate-950"
        >
          {saving ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Plus className="h-3.5 w-3.5" />}
          Add Train
        </button>
      </form>

      <div className="space-y-3">
        {trains.map((t) => (
          <div
            key={t.id}
            className="surface-card flex flex-wrap items-center justify-between gap-4 rounded-2xl p-4 text-xs"
          >
            <div>
              <div className="flex items-center gap-2">
                <span className="font-mono rounded-lg bg-emerald-500/12 px-2 py-0.5 font-bold text-emerald-700 dark:text-emerald-300">
                  #{t.trainNumber}
                </span>
                <span className="text-sm font-extrabold text-slate-900 dark:text-white">
                  {t.name}
                </span>
                <span className="font-mono text-slate-500 dark:text-slate-400">
                  Dep {t.departureTimeHHMM} BST
                </span>
              </div>
              <p className="mt-1 text-slate-600 dark:text-slate-300">
                Stops: {t.stops.map((s) => s.stationCode).join(" → ")} · Coaches:{" "}
                {t.coaches.map((c) => `${c.coachCode}(${c.seatClass})`).join(", ")}
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => openEditTrain(t)}
                className="inline-flex items-center gap-1 rounded-xl border border-emerald-500/35 bg-emerald-500/10 px-3 py-1.5 font-semibold text-emerald-700 hover:bg-emerald-500/20 dark:border-emerald-400/30 dark:text-emerald-300"
              >
                <Pencil className="h-3 w-3" />
                Edit Fares
              </button>
              <button
                type="button"
                onClick={() => void handleToggleTrain(t)}
                className="rounded-xl border border-slate-200 px-3 py-1.5 font-semibold text-slate-700 hover:border-emerald-500/40 dark:border-white/15 dark:text-slate-200"
              >
                {t.active ? "Active (Pause)" : "Paused (Activate)"}
              </button>
            </div>
          </div>
        ))}
      </div>

      {editingTrain && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-4 backdrop-blur-xs"
          role="dialog"
          aria-modal="true"
        >
          <form
            onSubmit={(e) => void handleSaveTrainEdit(e)}
            className="surface-card w-full max-w-md space-y-4 rounded-3xl p-6 shadow-2xl"
          >
            <div className="flex items-start justify-between gap-2">
              <div>
                <h3 className="text-base font-extrabold text-slate-900 dark:text-white">
                  Edit #{editingTrain.trainNumber} {editingTrain.name}
                </h3>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  Update base departure time & per-km class rates (BDT/km).
                </p>
              </div>
              <button
                type="button"
                onClick={() => setEditingTrain(null)}
                className="rounded-lg p-1 text-slate-400 hover:text-slate-700 dark:hover:text-white"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div>
              <label className="mb-1 block text-[11px] font-semibold uppercase text-slate-500 dark:text-slate-400">
                Departure Time (HH:mm BST)
              </label>
              <input
                value={editDep}
                onChange={(e) => setEditDep(e.target.value)}
                pattern="^([01]\d|2[0-3]):[0-5]\d$"
                required
                className="rail-input font-mono w-full rounded-xl px-3 py-2 text-xs"
              />
            </div>

            <div className="grid grid-cols-2 gap-3">
              {(
                ["AC_BERTH", "AC_CHAIR", "FIRST_CHAIR", "SHOVAN_CHAIR"] as const
              ).map((cls) => (
                <div key={cls}>
                  <label className="mb-1 block text-[11px] font-semibold uppercase text-slate-500 dark:text-slate-400">
                    {cls.replace("_", " ")} (৳/km)
                  </label>
                  <input
                    type="number"
                    step="0.1"
                    min="0.5"
                    max="100"
                    required
                    value={editRates[cls]}
                    onChange={(e) =>
                      setEditRates((prev) => ({
                        ...prev,
                        [cls]: Number(e.target.value) || 0.5,
                      }))
                    }
                    className="rail-input font-mono w-full rounded-xl px-3 py-2 text-xs"
                  />
                </div>
              ))}
            </div>

            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setEditingTrain(null)}
                className="rounded-xl border border-slate-200 px-4 py-2 text-xs font-semibold text-slate-700 dark:border-white/15 dark:text-slate-200"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={savingEdit}
                className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-600 px-4 py-2 text-xs font-semibold text-white hover:bg-emerald-500 disabled:opacity-50 dark:bg-emerald-500 dark:text-slate-950"
              >
                {savingEdit && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
                Save Changes
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
