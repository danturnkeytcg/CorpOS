import { useState } from "react";
export function EmailFields({ company, email, invites = [] }) {
  const [domain, setDomain] = useState(
    company ? company.employee_domain || "" : email.split("@").at(-1),
  );
  const normalized = domain.trim().toLowerCase();
  const canceled = normalized
    ? invites.filter((i) => i.email.split("@").at(-1) !== normalized)
    : [];
  return (
    <div className="mailFields">
      <label>
        Employee email domain
        <input
          name="domain_name"
          value={domain}
          onChange={(e) => setDomain(e.target.value)}
          maxLength={253}
          placeholder="company.com"
        />
      </label>
      <small>
        {normalized
          ? "Only invited people with a verified @" +
            normalized +
            " address can join. Subdomains are excluded."
          : "Invited employees can join with any verified email domain."}{" "}
        Leave blank to allow any domain. Existing members keep access.
      </small>
      {canceled.length > 0 && (
        <p className="late">
          Saving cancels pending invitations for{" "}
          {canceled.map((i) => i.email).join(", ")}.
        </p>
      )}
      <label>
        Invitation email app
        <select
          name="provider"
          defaultValue={company?.mail_provider || "default"}
        >
          <option value="default">Default mail app</option>
          <option value="google">Google Workspace · Gmail</option>
          <option value="microsoft">Microsoft 365 · Outlook</option>
        </select>
      </label>
      <small>
        Opens a draft for you to send. CorpOS sign-in emails are handled
        separately.
      </small>
    </div>
  );
}
export function draft(company, email, url) {
  const subject = "Join " + company.name + " on CorpOS";
  const body =
    "Use this link within seven days to join " +
    company.name +
    " with " +
    email +
    ": " +
    url;
  if (company.mail_provider === "google")
    return (
      "https://mail.google.com/mail/?" +
      new URLSearchParams({ view: "cm", fs: "1", to: email, su: subject, body })
    );
  if (company.mail_provider === "microsoft")
    return (
      "https://outlook.office.com/mail/deeplink/compose?" +
      new URLSearchParams({ to: email, subject, body })
    );
  return (
    "mailto:" +
    encodeURIComponent(email) +
    "?subject=" +
    encodeURIComponent(subject) +
    "&body=" +
    encodeURIComponent(body)
  );
}
