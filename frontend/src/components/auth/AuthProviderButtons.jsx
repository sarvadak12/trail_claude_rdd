import { Button } from "@/components/ui/button";
import GoogleIcon from "@/components/GoogleIcon";

export default function AuthProviderButtons({ onGoogle }) {
  return (
    <>
      <Button
        type="button"
        variant="outline"
        className="h-12 w-full text-sm font-medium transition-all duration-200 active:scale-[0.99]"
        onClick={onGoogle}
      >
        <GoogleIcon className="mr-2 h-5 w-5" />
        Continue with Google
      </Button>

      <div className="relative my-6">
        <div className="absolute inset-0 flex items-center">
          <div className="w-full border-t border-border" />
        </div>
        <div className="relative flex justify-center text-xs uppercase">
          <span className="bg-card px-3 text-muted-foreground">or</span>
        </div>
      </div>
    </>
  );
}