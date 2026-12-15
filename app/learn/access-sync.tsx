"use client";

import { useEffect } from "react";
import { useRouter } from "next/navigation";
import { getAccessToken } from "@/lib/client-auth";

const SYNC_KEY = "easymath-syllabus-sync";

/**
 * The chapter page is decided from the session cookie. A signed-in student
 * whose cookie is not ready yet would otherwise see a Pro chapter as closed.
 * If their account can open every chapter, save the cookie and render again.
 * This does not load lesson text.
 */
export default function SyllabusAccessSync() {
  const router = useRouter();

  useEffect(() => {
    let cancelled = false;

    void (async () => {
      try {
        if (sessionStorage.getItem(SYNC_KEY) === "1") {
          return;
        }
      } catch {
        return;
      }

      const token = await getAccessToken();

      if (!token || cancelled) {
        return;
      }

      try {
        const [cookieResponse, accessResponse] = await Promise.all([
          fetch("/api/auth/session-cookie", {
            method: "POST",
            headers: { Authorization: `Bearer ${token}` },
          }),
          fetch("/api/learn/access", {
            headers: { Authorization: `Bearer ${token}` },
            cache: "no-store",
          }),
        ]);

        if (cancelled || !cookieResponse.ok || !accessResponse.ok) {
          return;
        }

        const data = (await accessResponse.json()) as { opensAll?: boolean };

        if (!data.opensAll) {
          return;
        }

        try {
          sessionStorage.setItem(SYNC_KEY, "1");
        } catch {
          return;
        }

        if (!cancelled) {
          router.refresh();
        }
      } catch {
        // Stay on the locked chapter. The lesson is not fetched here.
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [router]);

  return null;
}
