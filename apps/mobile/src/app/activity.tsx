import { Redirect } from "expo-router";

// Preserve links from earlier versions.
export default function ActivityCenter() {
  return <Redirect href="/memories" />;
}
