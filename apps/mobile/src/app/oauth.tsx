import { Redirect } from "expo-router";

// Android also delivers the browser callback as a deep link to Expo Router.
export default function OAuthReturn() {
  return <Redirect href="/" />;
}
