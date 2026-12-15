// Shared ffmpeg streaming encoder and ffprobe frame-count verification helpers.

export function encodeArgsForEncoder(encoder, crf = 18) {
  if (encoder === "libx264") {
    return ["-c:v", "libx264", "-preset", "medium", "-crf", String(crf), "-tune", "animation"];
  }
  return ["-c:v", encoder];
}

export function requireFfmpeg() {
  const ffmpeg = Bun.which("ffmpeg");
  if (!ffmpeg) throw new Error("ffmpeg not found in PATH");
  return ffmpeg;
}

export function verifyFrameCount(videoPath, expectedFrames) {
  const ffprobe = Bun.which("ffprobe");
  if (!ffprobe) return;
  const probe = Bun.spawnSync([
    ffprobe,
    "-v",
    "error",
    "-select_streams",
    "v:0",
    "-count_frames",
    "-show_entries",
    "stream=nb_read_frames",
    "-of",
    "default=noprint_wrappers=1:nokey=1",
    videoPath,
  ]);
  const actual = Number(probe.stdout.toString().trim());
  if (probe.exitCode !== 0 || actual !== expectedFrames) {
    throw new Error(
      `Expected ${expectedFrames} frames in ${videoPath}, ffprobe reported ${actual}`,
    );
  }
}

// Spawns ffmpeg, drains stderr concurrently to avoid pipe deadlocks, kills and reaps the child
// on any writer failure, and attaches ffmpeg stderr text to errors.
export async function runFfmpeg({ args, writeFrames }) {
  const ffmpeg = requireFfmpeg();
  const proc = Bun.spawn([ffmpeg, ...args], {
    stdin: "pipe",
    stdout: "inherit",
    stderr: "pipe",
  });
  const stderrPromise = new Response(proc.stderr).text();

  try {
    await writeFrames(proc.stdin);
    await proc.stdin.end();
  } catch (error) {
    try {
      proc.kill();
    } catch {
      // Child already exited
    }
    await proc.exited;
    const stderrText = (await stderrPromise).trim();
    const detail = stderrText ? ` (ffmpeg stderr: ${stderrText})` : "";
    throw new Error(`${error instanceof Error ? error.message : String(error)}${detail}`, {
      cause: error,
    });
  }

  const stderrText = (await stderrPromise).trim();
  const exitCode = await proc.exited;
  if (exitCode !== 0) {
    throw new Error(`ffmpeg exited with code ${exitCode}${stderrText ? `: ${stderrText}` : ""}`);
  }
}
