// A pretend TVmaze with invented series, for tests and offline work.
import { createServer } from "node:http";

type Spec = {
  id: number;
  name: string;
  genres: string[];
  status: string;
  network: string;
  seasons: number[];
  start: string;
  gapDays?: number;
  runtime: number | null;
  color: string;
};

export const SPECS: Spec[] = [
  { id: 1, name: "Harbour Lights", genres: ["Drama", "Crime"], status: "Ended", network: "Channel North", seasons: [8, 8, 10], start: "2016-01-10", runtime: 50, color: "#21506b" },
  { id: 2, name: "The Long Orbit", genres: ["Science-Fiction", "Drama", "Adventure"], status: "Running", network: "Streamly", seasons: [10, 10, 10], start: "2024-02-01", runtime: 58, color: "#5b2c6f" },
  { id: 3, name: "Flat 4B", genres: ["Comedy"], status: "Ended", network: "Laugh TV", seasons: [22, 24, 24, 23, 24, 20], start: "2008-09-15", runtime: 22, color: "#c0762b" },
  { id: 4, name: "Kitchen Confidence", genres: ["Food"], status: "Running", network: "Streamly", seasons: [6, 6], start: new Date(Date.now() - 155 * 86_400_000).toISOString().slice(0, 10), gapDays: 20, runtime: 40, color: "#8d3b2f" },
  { id: 5, name: "Night Ferry", genres: ["Thriller", "Mystery"], status: "Ended", network: "Channel North", seasons: [6], start: "2021-10-01", runtime: 62, color: "#1f3a3d" },
  { id: 6, name: "A Very Long Title About the Quiet People of the Valley", genres: [], status: "To Be Determined", network: "Public One", seasons: [5, 5], start: "2019-03-03", runtime: null, color: "#54632c" },
  { id: 7, name: "Copper & Clay", genres: ["Drama", "Romance"], status: "Ended", network: "Public One", seasons: [10, 10], start: "2012-05-06", runtime: 45, color: "#a14a3b" },
  { id: 8, name: "Signal Loss", genres: ["Science-Fiction", "Horror"], status: "Ended", network: "Streamly", seasons: [8, 8, 8, 9], start: "2017-07-15", runtime: 51, color: "#3a2430" },
  { id: 9, name: "Referee!", genres: ["Comedy", "Sports"], status: "Ended", network: "Laugh TV", seasons: [10, 12, 12], start: "2020-08-14", runtime: 32, color: "#2c6e49" },
  { id: 10, name: "Paper Kings", genres: ["Drama", "History"], status: "In Development", network: "Streamly", seasons: [], start: "2027-01-01", runtime: 55, color: "#6b5b2a" },
];

const DAY = 86_400_000;

function toShow(spec: Spec, base: string) {
  let time = Date.parse(spec.start);
  let id = spec.id * 1000;
  const image = (kind: string) => ({ medium: `${base}/img/${spec.id}-${kind}.svg`, original: `${base}/img/${spec.id}-${kind}.svg` });
  const episodes = spec.seasons.flatMap((count, index) => {
    if (index > 0 && !spec.gapDays) time += 200 * DAY;
    return Array.from({ length: count }, (_, position) => {
      const episode = {
        id: ++id,
        season: index + 1,
        number: position + 1,
        name: `Chapter ${position + 1}`,
        airdate: new Date(time).toISOString().slice(0, 10),
        runtime: spec.runtime,
        image: position % 5 === 4 ? null : image("still"),
        summary: "<p>Someone keeps a <b>secret</b> &amp; someone else finds out.</p>",
      };
      time += (spec.gapDays ?? 7) * DAY;
      return episode;
    });
  });
  return {
    id: spec.id,
    name: spec.name,
    status: spec.status,
    premiered: spec.start,
    ended: spec.status === "Ended" ? (episodes.at(-1)?.airdate ?? null) : null,
    language: "English",
    genres: spec.genres,
    averageRuntime: spec.runtime,
    runtime: spec.runtime,
    url: `https://www.tvmaze.com/shows/${spec.id}`,
    rating: { average: 9 - spec.id / 5 },
    summary: `<p><b>${spec.name}</b> follows a small group of people through a year that changes them.</p>`,
    image: image("poster"),
    network: { name: spec.network },
    webChannel: null,
    _embedded: { episodes },
  };
}

function picture(spec: Spec, kind: string) {
  const [width, height] = kind === "poster" ? [210, 295] : [250, 140];
  const words = kind === "poster" ? spec.name.split(" ").slice(0, 4) : [];
  const lines = words.map((word, i) => `<text x="16" y="${210 + i * 24 - words.length * 6}" font-size="22" font-weight="700" fill="#fff" font-family="sans-serif">${word.replace("&", "&amp;")}</text>`);
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}"><rect width="100%" height="100%" fill="${spec.color}"/><circle cx="${width * 0.7}" cy="${height * 0.3}" r="${height * 0.22}" fill="#fff" opacity=".18"/><path d="M0 ${height * 0.62} L${width * 0.4} ${height * 0.42} L${width} ${height * 0.7} V${height} H0Z" fill="#000" opacity=".22"/>${lines.join("")}</svg>`;
}

export async function startFakeTvmaze(port = 0) {
  let base = "";
  let calls = 0;
  const overrides = new Map<number, (show: ReturnType<typeof toShow>) => unknown>();
  const server = createServer((request, response) => {
    calls++;
    const url = new URL(request.url ?? "/", base);
    const send = (status: number, body: string, type = "application/json") => {
      response.writeHead(status, { "content-type": type, "access-control-allow-origin": "*" });
      response.end(body);
    };
    const image = /^\/img\/(\d+)-(\w+)\.svg$/.exec(url.pathname);
    if (image) return send(200, picture(SPECS.find((spec) => spec.id === Number(image[1]))!, image[2]!), "image/svg+xml");
    if (url.pathname === "/catalog.json") {
      return send(200, JSON.stringify(SPECS.map((spec) => [spec.id, spec.name, spec.start, 9 - spec.id / 5, `${base}/img/${spec.id}-poster.svg`, spec.genres])));
    }
    if (url.pathname === "/search/shows") {
      const query = (url.searchParams.get("q") ?? "").toLowerCase();
      const found = SPECS.filter((spec) => spec.name.toLowerCase().includes(query));
      return send(200, JSON.stringify(found.map((spec) => ({ score: 1, show: { ...toShow(spec, base), _embedded: undefined } }))));
    }
    const spec = SPECS.find((candidate) => url.pathname === `/shows/${candidate.id}`);
    if (!spec) return send(404, "{}");
    const show = toShow(spec, base);
    return send(200, JSON.stringify(overrides.get(spec.id)?.(show) ?? show));
  });
  await new Promise<void>((resolve) => server.listen(port, "127.0.0.1", resolve));
  base = `http://localhost:${(server.address() as { port: number }).port}`;
  return {
    url: base,
    overrides,
    calls: () => calls,
    stop: () => new Promise((resolve) => server.close(resolve)),
  };
}
