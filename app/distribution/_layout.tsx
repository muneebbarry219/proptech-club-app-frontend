import { Stack, useRouter } from "expo-router";
import { ActivityIndicator, View } from "react-native";
import { LogIn, RefreshCw } from "lucide-react-native";
import { DistributionProvider, useDistribution } from "../../features/distribution/store";
import { Button, DScreen, Empty } from "../../features/distribution/ui";

function Gate() {
  const router = useRouter();
  const { ready, signedIn, error, me, refresh } = useDistribution();

  if (!ready) {
    return (
      <View style={{ flex: 1, alignItems: "center", justifyContent: "center", backgroundColor: "#f4f1ff" }}>
        <ActivityIndicator color="#312FB8" />
      </View>
    );
  }
  if (!signedIn) {
    return (
      <DScreen title="Property Distribution" backTo="/home">
        <Empty title="Sign in required" text="Sign in with your developer, broker or LandTrack account to continue." />
        <Button label="Sign in" icon={LogIn} onPress={() => router.push("/auth/sign-in" as any)} />
      </DScreen>
    );
  }
  if (error && !me) {
    return (
      <DScreen title="Property Distribution" backTo="/home">
        <Empty title="Could not load the platform" text={error} />
        <Button label="Try again" icon={RefreshCw} onPress={() => void refresh()} />
      </DScreen>
    );
  }
  return <Stack screenOptions={{ headerShown: false }} />;
}

export default function DistributionLayout() {
  return (
    <DistributionProvider>
      <Gate />
    </DistributionProvider>
  );
}
