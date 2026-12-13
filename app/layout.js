import "./style.css";
export const metadata = {
  title: "CorpOS · Workspace",
  referrer: "no-referrer",
};
export default function Layout({ children }) {
  return (
    <html lang="en">
      <body>{children}</body>
    </html>
  );
}
