import { useRef, useState } from "react";
import { CheckCircle2, ImagePlus, Loader2, X } from "lucide-react";
import { submitRoadReport } from "@/services/api";
import { DAMAGE_TYPES } from "@/lib/roadwatch";

const MAX_BYTES = 8 * 1024 * 1024;
const FIELD =
  "rounded-none border-0 border-b border-primary/40 bg-transparent px-0 py-4 outline-none transition-colors focus:border-primary focus:ring-0";

export default function ReportForm({ className = "" }) {
  const [form, setForm] = useState({ name: "", email: "", location: "", damageType: "", description: "" });
  const [image, setImage] = useState(null);
  const [preview, setPreview] = useState(null);
  const [saving, setSaving] = useState(false);
  const [sent, setSent] = useState(false);
  const [error, setError] = useState(null);
  const inputRef = useRef(null);

  const setField = (key) => (event) => setForm((current) => ({ ...current, [key]: event.target.value }));

  const chooseImage = (file) => {
    if (!file) return;
    if (!file.type.startsWith("image/")) {
      setError("Choose an image file for the road photo.");
      return;
    }
    if (file.size > MAX_BYTES) {
      setError("That image is larger than 8 MB. Choose a smaller one.");
      return;
    }
    setError(null);
    setImage(file);
    setPreview((current) => {
      if (current) URL.revokeObjectURL(current);
      return URL.createObjectURL(file);
    });
  };

  const removeImage = () => {
    if (preview) URL.revokeObjectURL(preview);
    setImage(null);
    setPreview(null);
    if (inputRef.current) inputRef.current.value = "";
  };

  const reset = () => {
    removeImage();
    setForm({ name: "", email: "", location: "", damageType: "", description: "" });
    setError(null);
    setSent(false);
  };

  const submit = async (event) => {
    event.preventDefault();
    setError(null);
    setSaving(true);
    try {
      await submitRoadReport({
        name: form.name,
        email: form.email,
        location: form.location,
        damageType: form.damageType,
        description: form.description,
        image,
      });
      setSent(true);
    } catch (submitError) {
      setError(submitError?.message || "The report could not be submitted.");
    } finally {
      setSaving(false);
    }
  };

  if (sent) {
    return (
      <div className={`rounded-[24px] bg-provider-panel p-8 text-center sm:p-10 ${className}`}>
        <CheckCircle2 className="mx-auto h-12 w-12 text-primary" aria-hidden="true" />
        <h3 className="mt-5 text-3xl font-semibold">Report received.</h3>
        <p className="mt-3 text-muted-foreground">
          Your road report was accepted by the RoadWatch service and saved with the other records.
        </p>
        <button
          type="button"
          onClick={reset}
          className="mt-7 rounded-full border border-primary/40 px-6 py-3 text-sm font-semibold text-primary transition-colors hover:bg-primary/5"
        >
          Submit another report
        </button>
      </div>
    );
  }

  return (
    <div className={`rounded-[24px] bg-provider-panel p-7 sm:p-10 ${className}`}>
      <p className="text-sm font-semibold">Road report</p>
      <h3 className="mt-4 text-3xl font-medium tracking-[-.03em] sm:text-4xl">Tell us what you found</h3>

      <form onSubmit={submit} className="mt-8 grid gap-x-6 gap-y-4 sm:grid-cols-2">
        <input
          required
          aria-label="Name"
          placeholder="Name"
          className={FIELD}
          value={form.name}
          onChange={setField("name")}
        />
        <input
          required
          aria-label="Email"
          type="email"
          placeholder="Email"
          className={FIELD}
          value={form.email}
          onChange={setField("email")}
        />
        <input
          required
          aria-label="Road location"
          placeholder="Road location"
          className={`${FIELD} sm:col-span-2`}
          value={form.location}
          onChange={setField("location")}
        />
        <select
          required
          aria-label="Damage type"
          className={`${FIELD} sm:col-span-2`}
          value={form.damageType}
          onChange={setField("damageType")}
        >
          <option value="">Damage type</option>
          {DAMAGE_TYPES.map((type) => (
            <option key={type.value} value={type.value}>
              {type.label}
            </option>
          ))}
        </select>
        <textarea
          aria-label="Description"
          rows={3}
          placeholder="What does it look like? (optional)"
          className={`${FIELD} sm:col-span-2`}
          value={form.description}
          onChange={setField("description")}
        />

        <div className="sm:col-span-2">
          <input
            ref={inputRef}
            id="report-road-image"
            type="file"
            accept="image/*"
            className="sr-only"
            onChange={(event) => chooseImage(event.target.files && event.target.files[0])}
          />
          {preview ? (
            <div className="flex items-center gap-4">
              <img src={preview} alt="" className="h-20 w-24 rounded-[16px] object-cover" />
              <div className="text-sm">
                <p className="font-semibold">{image?.name}</p>
                <button
                  type="button"
                  onClick={removeImage}
                  className="mt-1 inline-flex items-center gap-1 text-muted-foreground transition-colors hover:text-foreground"
                >
                  <X className="h-3.5 w-3.5" aria-hidden="true" />
                  Remove photo
                </button>
              </div>
            </div>
          ) : (
            <label
              htmlFor="report-road-image"
              className="flex cursor-pointer items-center gap-3 rounded-[16px] border border-dashed border-primary/40 px-5 py-4 text-sm text-muted-foreground transition-colors hover:border-primary hover:text-foreground"
            >
              <ImagePlus className="h-4 w-4" aria-hidden="true" />
              Add a photo of the road (optional)
            </label>
          )}
        </div>

        {error ? (
          <p className="rounded-[16px] bg-destructive/10 px-4 py-3 text-sm text-destructive sm:col-span-2">
            {error}
          </p>
        ) : null}

        <button
          type="submit"
          disabled={saving}
          className="mt-4 inline-flex items-center justify-center gap-2 rounded-full bg-primary p-4 font-bold text-primary-foreground transition hover:scale-[1.02] disabled:opacity-60 sm:col-span-2"
        >
          {saving ? (
            <>
              <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
              Submitting…
            </>
          ) : (
            "Submit Report"
          )}
        </button>
        <p className="text-xs leading-relaxed text-muted-foreground sm:col-span-2">
          A report is only confirmed once the RoadWatch service accepts it. If the service cannot be reached, the
          form tells you and nothing is saved.
        </p>
      </form>
    </div>
  );
}