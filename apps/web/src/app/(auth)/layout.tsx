export default function AuthLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return <main className="min-h-screen lg:h-screen lg:max-h-screen w-full max-w-full overflow-y-auto lg:overflow-hidden">{children}</main>;
}
