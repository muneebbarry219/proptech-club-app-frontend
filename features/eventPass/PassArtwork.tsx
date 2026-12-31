import { forwardRef } from "react";
import { Image, Platform, Text, View } from "react-native";
import { UserRound } from "lucide-react-native";
import {
  DEFAULT_PASS_TEMPLATE,
  PASS_HEIGHT,
  PASS_NAME,
  PASS_PHOTO,
  PASS_SUBTITLE,
  PASS_TEXT_COLOR,
  PASS_WIDTH,
  fitFontSize,
} from "./layout";

interface Props {
  /** Width on screen in points; the height follows the 4:5 pass. */
  width: number;
  templateUrl: string | null;
  photoUri: string | null;
  name: string;
  subtitle: string;
  /** Shows "Your name" style hints when a field is empty (the preview only). */
  showHints?: boolean;
  onTemplateLoad?: () => void;
  onPhotoLoad?: () => void;
}

type TextSpec = typeof PASS_NAME;

function PassLine({ text, spec, scale, faded }: { text: string; spec: TextSpec; scale: number; faded: boolean }) {
  const size = fitFontSize(text, spec);
  const boxHeight = spec.size * 1.5;
  return (
    <View
      style={{
        position: "absolute",
        left: ((PASS_WIDTH - spec.maxWidth) / 2) * scale,
        width: spec.maxWidth * scale,
        top: (spec.cy - boxHeight / 2) * scale,
        height: boxHeight * scale,
        justifyContent: "center",
      }}
    >
      <Text
        numberOfLines={1}
        adjustsFontSizeToFit={Platform.OS !== "web"}
        minimumFontScale={spec.minSize / spec.size}
        style={{
          color: PASS_TEXT_COLOR,
          opacity: faded ? 0.45 : 1,
          fontFamily: spec.family,
          fontSize: size * scale,
          lineHeight: size * 1.25 * scale,
          textAlign: "center",
          letterSpacing: 0,
        }}
      >
        {text}
      </Text>
    </View>
  );
}

/** The pass drawn with views: the on-screen preview, and on phones the image that is saved. */
const PassArtwork = forwardRef<View, Props>(function PassArtwork(
  { width, templateUrl, photoUri, name, subtitle, showHints = false, onTemplateLoad, onPhotoLoad },
  ref,
) {
  const scale = width / PASS_WIDTH;
  const height = PASS_HEIGHT * scale;
  const diameter = PASS_PHOTO.r * 2 * scale;
  const nameText = name.trim() || (showHints ? "Your Name" : "");
  const subtitleText = subtitle.trim() || (showHints ? "Designation - Company" : "");

  return (
    <View ref={ref} collapsable={false} style={{ width, height, backgroundColor: "#1B196A", overflow: "hidden" }}>
      <Image
        source={templateUrl ? { uri: templateUrl } : DEFAULT_PASS_TEMPLATE}
        // Explicit size: on web an absolute-fill image keeps its natural 1280 x 1600 size.
        style={{ position: "absolute", left: 0, top: 0, width, height }}
        resizeMode="cover"
        onLoad={onTemplateLoad}
      />
      <View
        style={{
          position: "absolute",
          left: (PASS_PHOTO.cx - PASS_PHOTO.r) * scale,
          top: (PASS_PHOTO.cy - PASS_PHOTO.r) * scale,
          width: diameter,
          height: diameter,
          borderRadius: diameter / 2,
          overflow: "hidden",
          alignItems: "center",
          justifyContent: "center",
          backgroundColor: "rgba(255,255,255,0.08)",
        }}
      >
        {photoUri ? (
          <Image source={{ uri: photoUri }} style={{ width: diameter, height: diameter }} resizeMode="cover" onLoad={onPhotoLoad} />
        ) : showHints ? (
          <UserRound size={diameter * 0.42} color="rgba(255,255,255,0.55)" strokeWidth={1.6} />
        ) : null}
      </View>
      {nameText ? <PassLine text={nameText} spec={PASS_NAME} scale={scale} faded={!name.trim()} /> : null}
      {subtitleText ? <PassLine text={subtitleText} spec={PASS_SUBTITLE} scale={scale} faded={!subtitle.trim()} /> : null}
    </View>
  );
});

export default PassArtwork;
