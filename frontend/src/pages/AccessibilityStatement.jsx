import { Link } from "react-router-dom";

export default function AccessibilityStatement() {
  return <main className="min-h-screen bg-background px-5 py-16 text-foreground sm:px-8 lg:px-[60px] lg:py-24">
    <article className="mx-auto max-w-3xl">
      <Link to="/" className="text-sm font-semibold text-muted-foreground hover:text-foreground">← Back to RoadWatch</Link>
      <h1 className="mt-10 text-5xl font-medium tracking-[-.04em] sm:text-6xl">Accessibility Statement</h1>
      <p className="mt-5 text-sm text-muted-foreground">Last updated: October 7, 2026</p>
      <div className="mt-12 space-y-10 leading-relaxed text-muted-foreground">
        <section><h2 className="!text-2xl !leading-tight text-foreground">Our commitment</h2><p className="mt-4">RoadWatch is committed to providing a website that is accessible to people of all abilities. We aim to conform to the Web Content Accessibility Guidelines (WCAG) 2.1 Level AA and continually work to improve the usability of our digital services.</p></section>
        <section><h2 className="!text-2xl !leading-tight text-foreground">Accessibility measures</h2><p className="mt-4">We work to support keyboard navigation, readable colour contrast, clear heading structure, adaptable layouts, understandable forms, and compatibility with commonly used assistive technologies. The road and vehicle animations on this site are decorative, are hidden from assistive technology, and stop entirely when your device requests reduced motion.</p></section>
        <section><h2 className="!text-2xl !leading-tight text-foreground">Report a barrier</h2><p className="mt-4">If you experience an accessibility barrier or need information in another format, please tell us what page or feature caused difficulty and which assistive technology or browser you were using, if applicable. We will make reasonable efforts to respond and provide an accessible alternative.</p></section>
        <section><h2 className="!text-2xl !leading-tight text-foreground">Contact us</h2><p className="mt-4">Accessibility feedback can be shared with the operator of this RoadWatch service, who can also answer questions about the data shown on this site.</p></section>
      </div>
    </article>
  </main>;
}