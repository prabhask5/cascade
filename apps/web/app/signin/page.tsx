import { Keeps } from "@/components/keeps";
import { SignIn } from "@/components/sign-in";

export const dynamic = "force-static";
export default function Page() {
  return (
    <Keeps>
      <SignIn />
    </Keeps>
  );
}
