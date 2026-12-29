import { Keeps } from "@/components/keeps";
import { Setup } from "@/components/setup";

export const dynamic = "force-static";
export default function Page() {
  return (
    <Keeps>
      <Setup />
    </Keeps>
  );
}
