import { readFileSync, writeFileSync } from "node:fs";
import { Resvg } from "@resvg/resvg-js";

const res = "android/app/src/main/res/";
const icon = readFileSync("assets/nitimarg.svg", "utf8");
const paths = [...icon.matchAll(/<path fill="([^"]+)" d="([^"]+)"\/>/g)];
if (!paths.length) throw new Error("Missing civic mark");
const mark = paths.map(([path]) => path).join("\n");
function png(file, svg, width) {
  const image = new Resvg(svg, { fitTo: { mode: "width", value: width } });
  writeFileSync(file, image.render().asPng());
}
for (const size of [192,512]) png("assets/icon-" + size + ".png", icon, size);

// Leave the adaptive icon's outer area clear for launcher masks and motion.
const foreground = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="-36 -36 180 180">' + mark + '</svg>';
const vector = paths.map(([,color,d]) =>
  '    <path android:fillColor="' + color + '" android:pathData="' + d + '"/>').join("\n");
writeFileSync(res + "drawable-v24/ic_launcher_foreground.xml",
  '<vector xmlns:android="http://schemas.android.com/apk/res/android" android:width="108dp" android:height="108dp" android:viewportWidth="180" android:viewportHeight="180">\n' +
  '  <group android:translateX="36" android:translateY="36">\n' + vector + '\n  </group>\n</vector>\n');
const round = icon.replace('<rect ', '<rect rx="54" ');
const splash = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 360 360">' +
  '<rect width="360" height="360" fill="#0B1F3A"/><g transform="translate(126 126)">' + mark + '</g></svg>';
writeFileSync("assets/splash.svg", splash + "\n");
png(res + "drawable/splash.png", splash, 360);
for (const [dpi,scale] of Object.entries({mdpi:1,hdpi:1.5,xhdpi:2,xxhdpi:3,xxxhdpi:4})) {
  const prefix = res + "mipmap-" + dpi + "/ic_launcher";
  png(prefix + ".png", icon, 48 * scale);
  png(prefix + "_round.png", round, 48 * scale);
  png(prefix + "_foreground.png", foreground, 108 * scale);
  for (const orientation of ["land","port"]) {
    png(res + "drawable-" + orientation + "-" + dpi + "/splash.png", splash, 360 * scale);
  }
}
