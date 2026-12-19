export default function ContactSection({
  title,
  description,
  email,
}: {
  title: string;
  description: string;
  email: string;
}) {
  return (
    <div className="space-y-3 border-t pt-6">
      <h2 className="section-heading">{title}</h2>
      <p className="max-w-lg leading-relaxed text-muted-foreground">{description}</p>
      <a href={`mailto:${email}`} className="inline-flex min-h-11 items-center font-semibold text-primary underline-offset-4 hover:underline">
        {email}
      </a>
    </div>
  );
}
