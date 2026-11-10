"use client";
import { createContext, useContext } from "react";
import Link from "next/link";

// UI convenience only. Server actions and database triggers independently
// enforce the deadline. Missing provider always disables editing.
const WriteAccess = createContext(false);
export function WorkspaceAccess({ canWrite, children }: { canWrite: boolean; children: React.ReactNode }) {
  return <WriteAccess.Provider value={canWrite}>{children}</WriteAccess.Provider>;
}
export const useWriteAccess = () => useContext(WriteAccess);
export function ReadOnlyNotice() {
  return <div className="form-message" role="status">
    <p>Your trial has ended. Your records are safe and available to view and export.</p>
    <Link href="/settings">View access and export options</Link>
  </div>;
}
