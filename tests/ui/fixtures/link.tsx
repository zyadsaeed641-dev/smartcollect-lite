import type { AnchorHTMLAttributes } from "react";

// Navigation is a plain local link in the component harness, never a workspace.
export default function Link(props: AnchorHTMLAttributes<HTMLAnchorElement>) {
  return <a {...props} />;
}
