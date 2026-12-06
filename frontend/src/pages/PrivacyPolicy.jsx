import { Link } from "react-router-dom";

export default function PrivacyPolicy() {
  return <main className="min-h-screen bg-background px-5 py-16 text-foreground sm:px-8 lg:px-[60px] lg:py-24">
    <article className="mx-auto max-w-3xl">
      <Link to="/" className="text-sm font-semibold text-muted-foreground hover:text-foreground">← Back to RoadWatch</Link>
      <h1 className="mt-10 text-5xl font-medium tracking-[-.04em] sm:text-6xl">Privacy Policy</h1>
      <p className="mt-5 text-sm text-muted-foreground">Last updated: October 7, 2026</p>
      <div className="mt-12 space-y-10 leading-relaxed text-muted-foreground">
        <section><h2 className="!text-2xl !leading-tight text-foreground">Information we collect</h2><p className="mt-4">When you analyze a road image or submit a road report, RoadWatch receives the image you upload, the road location you provide, the damage type you select, your description, and the name and email address you enter. We also receive basic technical information needed to operate and secure this website.</p></section>
        <section><h2 className="!text-2xl !leading-tight text-foreground">How we use information</h2><p className="mt-4">Uploaded images are sent to the connected analysis service so visible road damage can be identified, and the result is stored with the record. Reports are used to display locations on the road map, to build road history, and to track how conditions change over time. We do not sell personal information or use submitted images for unrelated advertising.</p></section>
        <section><h2 className="!text-2xl !leading-tight text-foreground">Where information is stored</h2><p className="mt-4">Road images, reports, detections and analytics are stored by the RoadWatch backend that this website is connected to. The operator of that service controls access, retention and deletion. This website stores nothing beyond what you submit during a session.</p></section>
        <section><h2 className="!text-2xl !leading-tight text-foreground">Your choices</h2><p className="mt-4">You can update the details on your profile page at any time. To ask for records linked to you to be corrected or removed, contact the operator of this RoadWatch service.</p></section>
      </div>
    </article>
  </main>;
}