import Workspace from "./workspace";
export const dynamic = "force-dynamic";
export default function Page() {
  return (
    <Workspace
      preview={
        process.env.NODE_ENV === "development" &&
        process.env.CORPOS_PREVIEW === "1"
      }
    />
  );
}
