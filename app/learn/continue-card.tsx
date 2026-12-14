"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { getCurriculum } from "@/lib/syllabus";
import { readLearnTrack, type LearnTrack } from "@/lib/learn-client";

export default function ContinueCard() {
  const [track, setTrack] = useState<LearnTrack | null>(null);

  useEffect(() => {
    // localStorage is only available after mount.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setTrack(readLearnTrack());
  }, []);

  if (!track) return null;
  const curriculum = getCurriculum(track.curriculum);
  if (!curriculum) return null;

  return (
    <Link href={"/learn/" + track.curriculum + "/" + track.grade} className="lr-card" style={{ marginBottom: 18 }}>
      <div className="lr-card-meta" style={{ marginTop: 0 }}>Continue learning →</div>
      <div className="lr-card-title" style={{ marginTop: 6 }}>
        {curriculum.shortName} · Grade {track.grade}
      </div>
    </Link>
  );
}
