// @ts-ignore
import { cn } from "@/lib/utils";
import confetti from "canvas-confetti";
import { cva, type VariantProps } from "class-variance-authority";
import { AnimatePresence, motion, Transition, useInView, Variants } from "framer-motion";
import { AlertCircle, ArrowLeft, ArrowRight, Eye, EyeOff, Gem, Loader, Lock, Mail, X } from "lucide-react";
import React, { Children, forwardRef, useCallback, useEffect, useImperativeHandle, useMemo, useRef, useState } from "react";

type Api = { fire: (options?: any) => void }

export type ConfettiRef = Api | null

const Confetti = forwardRef<ConfettiRef, React.ComponentPropsWithRef<"canvas"> & { options?: any; globalOptions?: any; manualstart?: boolean }>((props, ref) => {

    const { options, globalOptions = { resize: true, useWorker: true }, manualstart = false, ...rest } = props

    const instanceRef = useRef<any | null>(null)

    const canvasRef = useCallback((node: HTMLCanvasElement) => {

        if (node !== null) {

            if (instanceRef.current) return

            instanceRef.current = confetti.create(node, { ...globalOptions, resize: true })

        } else {

            if (instanceRef.current) {

                instanceRef.current.reset()

                instanceRef.current = null

            }

        }

    }, [globalOptions])

    const fire = useCallback((opts = {}) => instanceRef.current?.({ ...options, ...opts }), [options])

    const api = useMemo(() => ({ fire }), [fire])

    useImperativeHandle(ref, () => api, [api])

    useEffect(() => { if (!manualstart) fire() }, [manualstart, fire])

    return <canvas ref={canvasRef} {...rest} />

})

Confetti.displayName = "Confetti";

type TextLoopProps = { children: React.ReactNode[]; className?: string; interval?: number; transition?: Transition; variants?: Variants; onIndexChange?: (index: number) => void; stopOnEnd?: boolean; };

export function TextLoop({ children, className, interval = 2, transition = { duration: 0.3 }, variants, onIndexChange, stopOnEnd = false }: TextLoopProps) {

    const [currentIndex, setCurrentIndex] = useState(0);

    const items = Children.toArray(children);

    useEffect(() => {

        const intervalMs = interval * 1000;

        const timer = setInterval(() => {

            setCurrentIndex((current) => {

                if (stopOnEnd && current === items.length - 1) {

                    clearInterval(timer);

                    return current;

                }

                const next = (current + 1) % items.length;

                onIndexChange?.(next);

                return next;

            });

        }, intervalMs);

        return () => clearInterval(timer);

    }, [items.length, interval, onIndexChange, stopOnEnd]);

    const motionVariants: Variants = {

        initial: { y: 20, opacity: 0 },

        animate: { y: 0, opacity: 1 },

        exit: { y: -20, opacity: 0 },

    };

    return (

        <div className={cn('relative inline-block whitespace-nowrap', className)}>

            <AnimatePresence mode='popLayout' initial={false}>

                <motion.div key={currentIndex} initial='initial' animate='animate' exit='exit' transition={transition} variants={variants || motionVariants}>

                    {items[currentIndex]}

                </motion.div>

            </AnimatePresence>

        </div>

    );

}

interface BlurFadeProps { children: React.ReactNode; className?: string; variant?: { hidden: { y: number }; visible: { y: number } }; duration?: number; delay?: number; yOffset?: number; inView?: boolean; inViewMargin?: any; blur?: string; }

function BlurFade({ children, className, variant, duration = 0.4, delay = 0, yOffset = 6, inView = true, inViewMargin = "-50px", blur = "6px" }: BlurFadeProps) {

    const ref = useRef(null);

    const inViewResult = useInView(ref, { once: true, margin: inViewMargin });

    const isInView = !inView || inViewResult;

    const defaultVariants: Variants = {

        hidden: { y: yOffset, opacity: 0, filter: `blur(${blur})` },

        visible: { y: -yOffset, opacity: 1, filter: `blur(0px)` },

    };

    const combinedVariants = variant || defaultVariants;

    return (

        <motion.div ref={ref} initial="hidden" animate={isInView ? "visible" : "hidden"} exit="hidden" variants={combinedVariants} transition={{ delay: 0.04 + delay, duration, ease: "easeOut" }} className={className}>

            {children}

        </motion.div>

    );

}

const glassButtonVariants = cva("relative isolate all-unset cursor-pointer rounded-full transition-all", { variants: { size: { default: "text-base font-medium", sm: "text-sm font-medium", lg: "text-lg font-medium", icon: "h-10 w-10" } }, defaultVariants: { size: "default" } });

const glassButtonTextVariants = cva("glass-button-text relative block select-none tracking-tighter", { variants: { size: { default: "px-6 py-3.5", sm: "px-4 py-2", lg: "px-8 py-4", icon: "flex h-10 w-10 items-center justify-center" } }, defaultVariants: { size: "default" } });

export interface GlassButtonProps extends React.ButtonHTMLAttributes<HTMLButtonElement>, VariantProps<typeof glassButtonVariants> { contentClassName?: string; }

const GlassButton = React.forwardRef<HTMLButtonElement, GlassButtonProps>(

    ({ className, children, size, contentClassName, onClick, ...props }, ref) => {

        const handleWrapperClick = (e: React.MouseEvent<HTMLDivElement>) => {

            const button = e.currentTarget.querySelector('button');

            if (button && e.target !== button) button.click();

        };

        return (

            <div className={cn("glass-button-wrap cursor-pointer rounded-full relative", className)} onClick={handleWrapperClick}>

                <button className={cn("glass-button relative z-10", glassButtonVariants({ size }))} ref={ref} onClick={onClick} {...props}>

                    <span className={cn(glassButtonTextVariants({ size }), contentClassName)}>{children}</span>

                </button>

                <div className="glass-button-shadow rounded-full pointer-events-none"></div>

            </div>

        );

    }

);

GlassButton.displayName = "GlassButton";

export const GradientBackground = () => (

    <>

        <style>

            {` @keyframes float1 { 0% { transform: translate(0, 0); } 50% { transform: translate(-10px, 10px); } 100% { transform: translate(0, 0); } } @keyframes float2 { 0% { transform: translate(0, 0); } 50% { transform: translate(10px, -10px); } 100% { transform: translate(0, 0); } } `}

        </style>

        <svg width="100%" height="100%" viewBox="0 0 800 600" fill="none" xmlns="http://www.w3.org/2000/svg" preserveAspectRatio="xMidYMid slice" className="absolute top-0 left-0 w-full h-full">

            <defs>

                <linearGradient id="rev_grad1" x1="0%" y1="0%" x2="100%" y2="100%"><stop offset="0%" style={{ stopColor: 'var(--color-primary)', stopOpacity: 0.8 }} /><stop offset="100%" style={{ stopColor: 'var(--color-chart-3)', stopOpacity: 0.6 }} /></linearGradient>

                <linearGradient id="rev_grad2" x1="0%" y1="0%" x2="100%" y2="100%"><stop offset="0%" style={{ stopColor: 'var(--color-chart-4)', stopOpacity: 0.9 }} /><stop offset="50%" style={{ stopColor: 'var(--color-secondary)', stopOpacity: 0.7 }} /><stop offset="100%" style={{ stopColor: 'var(--color-chart-1)', stopOpacity: 0.6 }} /></linearGradient>

                <radialGradient id="rev_grad3" cx="50%" cy="50%" r="50%"><stop offset="0%" style={{ stopColor: 'var(--color-destructive)', stopOpacity: 0.8 }} /><stop offset="100%" style={{ stopColor: 'var(--color-chart-5)', stopOpacity: 0.4 }} /></radialGradient>

                <filter id="rev_blur1" x="-50%" y="-50%" width="200%" height="200%"><feGaussianBlur stdDeviation="35" /></filter>

                <filter id="rev_blur2" x="-50%" y="-50%" width="200%" height="200%"><feGaussianBlur stdDeviation="25" /></filter>

                <filter id="rev_blur3" x="-50%" y="-50%" width="200%" height="200%"><feGaussianBlur stdDeviation="45" /></filter>

            </defs>

            <g style={{ animation: 'float1 20s ease-in-out infinite' }}>

                <ellipse cx="200" cy="500" rx="250" ry="180" fill="url(#rev_grad1)" filter="url(#rev_blur1)" transform="rotate(-30 200 500)" />

                <rect x="500" y="100" width="300" height="250" rx="80" fill="url(#rev_grad2)" filter="url(#rev_blur2)" transform="rotate(15 650 225)" />

            </g>

            <g style={{ animation: 'float2 25s ease-in-out infinite' }}>

                <circle cx="650" cy="450" r="150" fill="url(#rev_grad3)" filter="url(#rev_blur3)" opacity="0.7" />

                <ellipse cx="50" cy="150" rx="180" ry="120" fill="var(--color-accent)" filter="url(#rev_blur2)" opacity="0.8" />

            </g>

        </svg>

    </>

);

const GoogleIcon = (props: React.SVGProps<SVGSVGElement>) => (<svg {...props} xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64" className="w-6 h-6"> <g fillRule="evenodd" fill="none"> <g fillRule="nonzero" transform="translate(3, 2)"> <path fill="#4285F4" d="M57.8123233,30.1515267 C57.8123233,27.7263183 57.6155321,25.9565533 57.1896408,24.1212666 L29.4960833,24.1212666 L29.4960833,35.0674653 L45.7515771,35.0674653 C45.4239683,37.7877475 43.6542033,41.8844383 39.7213169,44.6372555 L39.6661883,45.0037254 L48.4223791,51.7870338 L49.0290201,51.8475849 C54.6004021,46.7020943 57.8123233,39.1313952 57.8123233,30.1515267"></path> <path fill="#34A853" d="M29.4960833,58.9921667 C37.4599129,58.9921667 44.1456164,56.3701671 49.0290201,51.8475849 L39.7213169,44.6372555 C37.2305867,46.3742596 33.887622,47.5868638 29.4960833,47.5868638 C21.6960582,47.5868638 15.0758763,42.4415991 12.7159637,35.3297782 L12.3700541,35.3591501 L3.26524241,42.4054492 L3.14617358,42.736447 C7.9965904,52.3717589 17.959737,58.9921667 29.4960833,58.9921667"></path> <path fill="#FBBC05" d="M12.7159637,35.3297782 C12.0932812,33.4944915 11.7329116,31.5279353 11.7329116,29.4960833 C11.7329116,27.4640054 12.0932812,25.4976752 12.6832029,23.6623884 L12.6667095,23.2715173 L3.44779955,16.1120237 L3.14617358,16.2554937 C1.14708246,20.2539019 0,24.7439491 0,29.4960833 C0,34.2482175 1.14708246,38.7380388 3.14617358,42.736447 L12.7159637,35.3297782"></path> <path fill="#EB4335" d="M29.4960833,11.4050769 C35.0347044,11.4050769 38.7707997,13.7975244 40.9011602,15.7968415 L49.2255853,7.66898166 C44.1130815,2.91684746 37.4599129,0 29.4960833,0 C17.959737,0 7.9965904,6.62018183 3.14617358,16.2554937 L12.6832029,23.6623884 C15.0758763,16.5505675 21.6960582,11.4050769 29.4960833,11.4050769"></path> </g> </g></svg>);

const GitHubIcon = (props: React.SVGProps<SVGSVGElement>) => (<svg {...props} xmlns="http://www.w3.org/2000/svg" viewBox="0 0 16 16" className="w-6 h-6"> <path fill="currentColor" d="M8 0C3.58 0 0 3.58 0 8c0 3.54 2.29 6.53 5.47 7.59.4.07.55-.17.55-.38 0-.19-.01-.82-.01-1.49-2.01.37-2.53-.49-2.69-.94-.09-.23-.48-.94-.82-1.13-.28-.15-.68-.52-.01-.53.63-.01 1.08.58 1.23.82.72 1.21 1.87.87 2.33.66.07-.52.28-.87.51-1.07-1.78-.2-3.64-.89-3.64-3.95 0-.87.31-1.59.82-2.15-.08-.2-.36-1.02.08-2.12 0 0 .67-.21 2.2.82.64-.18 1.32-.27 2-.27.68 0 1.36.09 2 .27 1.53-1.04 2.2-.82 2.2-.82.44 1.1.16 1.92.08 2.12.51.56.82 1.27.82 2.15 0 3.07-1.87 3.75-3.65 3.95.29.25.54.73.54 1.48 0 1.07-.01 1.93-.01 2.2 0 .21.15.46.55.38A8.013 8.013 0 0 0 16 8c0-4.42-3.58-8-8-8z" /> </svg>);

const DiscordIcon = (props: React.SVGProps<SVGSVGElement>) => (
    <svg {...props} viewBox="0 0 256 199" preserveAspectRatio="xMidYMid" className="w-6 h-6">
        <path
            d="M216.856 16.597A208.502 208.502 0 0 0 164.042 0c-2.275 4.113-4.933 9.645-6.766 14.046-19.692-2.961-39.203-2.961-58.533 0-1.832-4.4-4.55-9.933-6.846-14.046a207.809 207.809 0 0 0-52.855 16.638C5.618 67.147-3.443 116.4 1.087 164.956c22.169 16.555 43.653 26.612 64.775 33.193A161.094 161.094 0 0 0 79.735 175.3a136.413 136.413 0 0 1-21.846-10.632 108.636 108.636 0 0 0 5.356-4.237c42.122 19.702 87.89 19.702 129.51 0a131.66 131.66 0 0 0 5.355 4.237 136.07 136.07 0 0 1-21.886 10.653c4.006 8.02 8.638 15.67 13.873 22.848 21.142-6.58 42.646-16.637 64.815-33.213 5.316-56.288-9.08-105.09-38.056-148.36ZM85.474 135.095c-12.645 0-23.015-11.805-23.015-26.18s10.149-26.2 23.015-26.2c12.867 0 23.236 11.804 23.015 26.2.02 14.375-10.148 26.18-23.015 26.18Zm85.051 0c-12.645 0-23.014-11.805-23.014-26.18s10.148-26.2 23.014-26.2c12.867 0 23.236 11.804 23.015 26.2 0 14.375-10.148 26.18-23.015 26.18Z"
            fill="#5865F2"
        />
    </svg>
);

import { useSignIn, useSignUp } from '@clerk/tanstack-react-start';
import { Link, useNavigate } from '@tanstack/react-router';
import { DEV_EMAIL_CODE, devSignInWithEmailCode } from '@/lib/dev-email-session';

const TEXT_LOOP_INTERVAL = 1.5;

type AuthMode = "sign-in" | "sign-up";
type AuthStep = "email" | "password" | "code";

const DefaultLogo = () => (<img src="/rd_logo.png" alt="Record Demos" className="size-16 dark:brightness-75 before" />);

interface SignInComponentProps {

    logo?: React.ReactNode;

    brandName?: string;

}

export const SignInComponent = ({ logo = <DefaultLogo />, brandName = "RecordDemos" }: SignInComponentProps) => {

    const navigate = useNavigate();
    const { signIn, fetchStatus } = useSignIn();
    const { signUp, fetchStatus: signUpFetchStatus } = useSignUp();
    const authReady = fetchStatus !== "fetching" && signUpFetchStatus !== "fetching";

    const signInWith = (strategy: 'oauth_google' | 'oauth_github' | 'oauth_discord') => {
        if (!authReady) return;

        return signIn
            .sso({
                strategy,
                redirectCallbackUrl: '/sign-in/sso-callback',
                redirectUrl: '/studio',
            })
            .then(({ error }) => {
                if (error) console.error('OAuth error:', error);
            })
            .catch((err: unknown) => {
                console.error('OAuth error:', err);
            });
    };

    const [email, setEmail] = useState("");

    const [password, setPassword] = useState("");

    const [showPassword, setShowPassword] = useState(false);

    const [authMode, setAuthMode] = useState<AuthMode>("sign-in");

    const [authStep, setAuthStep] = useState<AuthStep>("email");

    const [code, setCode] = useState("");

    const [modalStatus, setModalStatus] = useState<'closed' | 'loading' | 'error' | 'success'>('closed');

    const [modalErrorMessage, setModalErrorMessage] = useState('');

    const confettiRef = useRef<ConfettiRef>(null);

    const isEmailValid = /\S+@\S+\.\S+/.test(email);

    const isPasswordValid = password.length >= 6;

    const isCodeValid = code.trim().length >= 6;

    const passwordInputRef = useRef<HTMLInputElement>(null);

    const codeInputRef = useRef<HTMLInputElement>(null);

    const loadingMessage = authStep === "code"
        ? "Checking your code..."
        : authMode === "sign-up"
            ? "Creating your account..."
            : "Signing you in...";

    const successMessage = authMode === "sign-up" ? "Account created." : "Welcome back!";

    const modalSteps = [

        { message: loadingMessage, icon: <Loader className="w-12 h-12 text-primary animate-spin" /> },

        { message: successMessage, icon: <Gem className="w-12 h-12 text-green-500" /> },

    ];

    const fireSideCanons = () => {

        const fire = confettiRef.current?.fire;

        if (fire) {

            const defaults = { startVelocity: 30, spread: 360, ticks: 60, zIndex: 100 };

            const particleCount = 50;

            fire({ ...defaults, particleCount, origin: { x: 0, y: 1 }, angle: 60 });

            fire({ ...defaults, particleCount, origin: { x: 1, y: 1 }, angle: 120 });

        }

    };

    const showAuthError = (message: string) => {
        setModalErrorMessage(message);
        setModalStatus('error');
    };

    const clerkMessage = (error: { longMessage?: string; message: string }) =>
        error.longMessage || error.message;

    const goToStudio = ({ decorateUrl }: { decorateUrl: (url: string) => string }) => {
        const url = decorateUrl("/studio");
        if (url.startsWith("http")) {
            window.location.href = url;
            return;
        }
        void navigate({ to: "/studio", search: { projectId: undefined } });
    };

    const finishSignUp = async () => {
        if (signUp.missingFields.includes("legal_accepted")) {
            const accepted = await signUp.update({ legalAccepted: true });
            if (accepted.error) {
                showAuthError(clerkMessage(accepted.error));
                return;
            }
        }

        if (signUp.unverifiedFields.includes("email_address")) {
            const sent = await signUp.verifications.sendEmailCode();
            if (sent.error) {
                showAuthError(clerkMessage(sent.error));
                return;
            }
            setCode("");
            setModalStatus("closed");
            setAuthStep("code");
            return;
        }

        if (signUp.isTransferable) {
            setAuthMode("sign-in");
            setAuthStep("password");
            showAuthError("That email already has an account. Enter the password to sign in.");
            return;
        }

        if (signUp.status !== "complete") {
            showAuthError("Additional details are required to finish creating this account.");
            return;
        }

        const finalized = await signUp.finalize({ navigate: goToStudio });
        if (finalized.error) {
            showAuthError(clerkMessage(finalized.error));
            return;
        }

        fireSideCanons();
        setModalStatus("success");
    };

    const handleSignIn = async () => {
        const { error } = await signIn.password({
            identifier: email,
            password,
        });

        if (error) {
            showAuthError(clerkMessage(error));
            return;
        }

        if (signIn.status !== "complete") {
            showAuthError("Additional verification is required to finish signing in.");
            return;
        }

        const finalized = await signIn.finalize({ navigate: goToStudio });
        if (finalized.error) {
            showAuthError(clerkMessage(finalized.error));
            return;
        }

        fireSideCanons();
        setModalStatus("success");
    };

    const handleSignUp = async () => {
        if (import.meta.env.DEV) {
            setCode("");
            setModalStatus("closed");
            setAuthStep("code");
            return;
        }

        const { error } = await signUp.password({
            emailAddress: email,
            password,
        });

        if (error) {
            showAuthError(clerkMessage(error));
            return;
        }

        await finishSignUp();
    };

    const handDevSession = async () => {
        if (signUp.emailAddress?.toLowerCase() === email.trim().toLowerCase()) {
            await signUp.password({
                emailAddress: `dev-release-${crypto.randomUUID()}@example.com`,
                password: "dev-release-pass",
            });
        }
        await signUp.reset();

        const { ticket } = await devSignInWithEmailCode({
            data: { email: email.trim(), password, code: DEV_EMAIL_CODE },
        });
        const { error } = await signIn.ticket({ ticket });
        if (error) {
            showAuthError(clerkMessage(error));
            return;
        }
        if (signIn.status !== "complete") {
            showAuthError("Dev sign-in needs another step before a session can start.");
            return;
        }

        const finalized = await signIn.finalize({ navigate: goToStudio });
        if (finalized.error) {
            showAuthError(clerkMessage(finalized.error));
            return;
        }

        fireSideCanons();
        setModalStatus("success");
    };

    const handleVerifyCode = async () => {
        if (import.meta.env.DEV) {
            if (code.trim() !== DEV_EMAIL_CODE) {
                showAuthError(`In dev, the email code is ${DEV_EMAIL_CODE}.`);
                return;
            }
            await handDevSession();
            return;
        }

        const { error } = await signUp.verifications.verifyEmailCode({
            code: code.trim(),
        });

        if (error) {
            showAuthError(clerkMessage(error));
            return;
        }

        await finishSignUp();
    };

    const handleResendCode = async () => {
        if (!authReady) return;
        setModalStatus("loading");
        const sent = await signUp.verifications.sendEmailCode();
        if (sent.error) {
            showAuthError(clerkMessage(sent.error));
            return;
        }
        setModalStatus("closed");
    };

    const handleFinalSubmit = async (e: React.FormEvent) => {

        e.preventDefault();

        if (modalStatus !== 'closed' || !authReady) return;
        if (authStep === 'email') {
            handleProgressStep();
            return;
        }
        if (authStep === 'password' && !isPasswordValid) return;
        if (authStep === 'code' && !isCodeValid) return;

        try {

            setModalStatus('loading');

            if (authStep === "code") {
                await handleVerifyCode();
                return;
            }

            if (authMode === "sign-up") {
                await handleSignUp();
                return;
            }

            await handleSignIn();

        } catch (err: unknown) {

            const message = err instanceof Error ? err.message : 'Something went wrong. Please try again.';
            showAuthError(message);

        }

    };

    const handleProgressStep = () => {

        if (authStep === 'email') {

            if (isEmailValid) setAuthStep("password");

        }

    };

    const handleKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {

        if (e.key === 'Enter') {

            e.preventDefault();

            handleProgressStep();

        }

    };

    const handleGoBack = () => {

        if (authStep === 'code') {
            setAuthStep('password');
            return;
        }

        if (authStep === 'password') setAuthStep('email');

    };

    const switchAuthMode = (mode: AuthMode) => {
        setAuthMode(mode);
        setAuthStep("email");
        setPassword("");
        setCode("");
        setModalStatus("closed");
        setModalErrorMessage("");
        void signUp.reset();
    };

    const closeModal = () => {

        setModalStatus('closed');

        setModalErrorMessage('');

    };

    useEffect(() => {

        if (authStep === 'password') setTimeout(() => passwordInputRef.current?.focus(), 500);
        if (authStep === 'code') setTimeout(() => codeInputRef.current?.focus(), 500);

    }, [authStep]);

    useEffect(() => {

        if (modalStatus === 'success') {

            fireSideCanons();

        }

    }, [modalStatus]);



    const Modal = () => (

        <AnimatePresence>

            {modalStatus !== 'closed' && (

                <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 backdrop-blur-sm">

                    <motion.div initial={{ scale: 0.9, opacity: 0 }} animate={{ scale: 1, opacity: 1 }} exit={{ scale: 0.9, opacity: 0 }} className="relative bg-card/80 border-4 border-border rounded-2xl p-8 w-full max-w-sm flex flex-col items-center gap-4 mx-2">

                        {(modalStatus === 'error' || modalStatus === 'success') && <button onClick={closeModal} className="absolute top-2 right-2 p-1 text-muted-foreground hover:text-foreground transition-colors"><X className="w-5 h-5" /></button>}

                        {modalStatus === 'error' && <>

                            <AlertCircle className="w-12 h-12 text-destructive" />

                            <p className="text-lg font-medium text-foreground">{modalErrorMessage}</p>

                            <GlassButton onClick={closeModal} size="sm" className="mt-4">Try Again</GlassButton>

                        </>}

                        {modalStatus === 'loading' &&

                            <TextLoop interval={TEXT_LOOP_INTERVAL} stopOnEnd={true}>

                                {modalSteps.slice(0, -1).map((step, i) =>

                                    <div key={i} className="flex flex-col items-center gap-4">

                                        {step.icon}

                                        <p className="text-lg font-medium text-foreground">{step.message}</p>

                                    </div>

                                )}

                            </TextLoop>

                        }

                        {modalStatus === 'success' &&

                            <div className="flex flex-col items-center gap-4">

                                {modalSteps[modalSteps.length - 1].icon}

                                <p className="text-lg font-medium text-foreground">{modalSteps[modalSteps.length - 1].message}</p>

                            </div>

                        }

                    </motion.div>

                </motion.div>

            )}

        </AnimatePresence>

    );

    return (

        <div className="bg-background min-h-screen w-screen flex flex-col">

            <style>{`

            input[type="password"]::-ms-reveal, input[type="password"]::-ms-clear { display: none !important; } input[type="password"]::-webkit-credentials-auto-fill-button, input[type="password"]::-webkit-strong-password-auto-fill-button { display: none !important; } input:-webkit-autofill, input:-webkit-autofill:hover, input:-webkit-autofill:focus, input:-webkit-autofill:active { -webkit-box-shadow: 0 0 0 30px transparent inset !important; -webkit-text-fill-color: var(--foreground) !important; background-color: transparent !important; background-clip: content-box !important; transition: background-color 5000s ease-in-out 0s !important; color: var(--foreground) !important; caret-color: var(--foreground) !important; } input:autofill { background-color: transparent !important; background-clip: content-box !important; -webkit-text-fill-color: var(--foreground) !important; color: var(--foreground) !important; } input:-internal-autofill-selected { background-color: transparent !important; background-image: none !important; color: var(--foreground) !important; -webkit-text-fill-color: var(--foreground) !important; } input:-webkit-autofill::first-line { color: var(--foreground) !important; -webkit-text-fill-color: var(--foreground) !important; }

            @property --angle-1 { syntax: "<angle>"; inherits: false; initial-value: -75deg; } @property --angle-2 { syntax: "<angle>"; inherits: false; initial-value: -45deg; }

            .glass-button-wrap { --anim-time: 400ms; --anim-ease: cubic-bezier(0.25, 1, 0.5, 1); --border-width: clamp(1px, 0.0625em, 4px); position: relative; z-index: 2; transform-style: preserve-3d; transition: transform var(--anim-time) var(--anim-ease); } .glass-button-wrap:has(.glass-button:active) { transform: rotateX(25deg); } .glass-button-shadow { --shadow-cutoff-fix: 2em; position: absolute; width: calc(100% + var(--shadow-cutoff-fix)); height: calc(100% + var(--shadow-cutoff-fix)); top: calc(0% - var(--shadow-cutoff-fix) / 2); left: calc(0% - var(--shadow-cutoff-fix) / 2); filter: blur(clamp(2px, 0.125em, 12px)); transition: filter var(--anim-time) var(--anim-ease); pointer-events: none; z-index: 0; } .glass-button-shadow::after { content: ""; position: absolute; inset: 0; border-radius: 9999px; background: linear-gradient(180deg, oklch(from var(--foreground) l c h / 20%), oklch(from var(--foreground) l c h / 10%)); width: calc(100% - var(--shadow-cutoff-fix) - 0.25em); height: calc(100% - var(--shadow-cutoff-fix) - 0.25em); top: calc(var(--shadow-cutoff-fix) - 0.5em); left: calc(var(--shadow-cutoff-fix) - 0.875em); padding: 0.125em; box-sizing: border-box; mask: linear-gradient(#000 0 0) content-box, linear-gradient(#000 0 0); mask-composite: exclude; transition: all var(--anim-time) var(--anim-ease); opacity: 1; }

            .glass-button { -webkit-tap-highlight-color: transparent; backdrop-filter: blur(clamp(1px, 0.125em, 4px)); transition: all var(--anim-time) var(--anim-ease); background: linear-gradient(-75deg, oklch(from var(--background) l c h / 5%), oklch(from var(--background) l c h / 20%), oklch(from var(--background) l c h / 5%)); box-shadow: inset 0 0.125em 0.125em oklch(from var(--foreground) l c h / 5%), inset 0 -0.125em 0.125em oklch(from var(--background) l c h / 50%), 0 0.25em 0.125em -0.125em oklch(from var(--foreground) l c h / 20%), 0 0 0.1em 0.25em inset oklch(from var(--background) l c h / 20%), 0 0 0 0 oklch(from var(--background) l c h); } .glass-button:hover { transform: scale(0.975); backdrop-filter: blur(0.01em); box-shadow: inset 0 0.125em 0.125em oklch(from var(--foreground) l c h / 5%), inset 0 -0.125em 0.125em oklch(from var(--background) l c h / 50%), 0 0.15em 0.05em -0.1em oklch(from var(--foreground) l c h / 25%), 0 0 0.05em 0.1em inset oklch(from var(--background) l c h / 50%), 0 0 0 0 oklch(from var(--background) l c h); } .glass-button-text { color: oklch(from var(--foreground) l c h / 90%); text-shadow: 0em 0.25em 0.05em oklch(from var(--foreground) l c h / 10%); transition: all var(--anim-time) var(--anim-ease); } .glass-button:hover .glass-button-text { text-shadow: 0.025em 0.025em 0.025em oklch(from var(--foreground) l c h / 12%); } .glass-button-text::after { content: ""; display: block; position: absolute; width: calc(100% - var(--border-width)); height: calc(100% - var(--border-width)); top: calc(0% + var(--border-width) / 2); left: calc(0% + var(--border-width) / 2); box-sizing: border-box; border-radius: 9999px; overflow: clip; background: linear-gradient(var(--angle-2), transparent 0%, oklch(from var(--background) l c h / 50%) 40% 50%, transparent 55%); z-index: 3; mix-blend-mode: screen; pointer-events: none; background-size: 200% 200%; background-position: 0% 50%; transition: background-position calc(var(--anim-time) * 1.25) var(--anim-ease), --angle-2 calc(var(--anim-time) * 1.25) var(--anim-ease); } .glass-button:hover .glass-button-text::after { background-position: 25% 50%; } .glass-button:active .glass-button-text::after { background-position: 50% 15%; --angle-2: -15deg; } .glass-button::after { content: ""; position: absolute; z-index: 1; inset: 0; border-radius: 9999px; width: calc(100% + var(--border-width)); height: calc(100% + var(--border-width)); top: calc(0% - var(--border-width) / 2); left: calc(0% - var(--border-width) / 2); padding: var(--border-width); box-sizing: border-box; background: conic-gradient(from var(--angle-1) at 50% 50%, oklch(from var(--foreground) l c h / 50%) 0%, transparent 5% 40%, oklch(from var(--foreground) l c h / 50%) 50%, transparent 60% 95%, oklch(from var(--foreground) l c h / 50%) 100%), linear-gradient(180deg, oklch(from var(--background) l c h / 50%), oklch(from var(--background) l c h / 50%)); mask: linear-gradient(#000 0 0) content-box, linear-gradient(#000 0 0); mask-composite: exclude; transition: all var(--anim-time) var(--anim-ease), --angle-1 500ms ease; box-shadow: inset 0 0 0 calc(var(--border-width) / 2) oklch(from var(--background) l c h / 50%); pointer-events: none; } .glass-button:hover::after { --angle-1: -125deg; } .glass-button:active::after { --angle-1: -75deg; } .glass-button-wrap:has(.glass-button:hover) .glass-button-shadow { filter: blur(clamp(2px, 0.0625em, 6px)); } .glass-button-wrap:has(.glass-button:hover) .glass-button-shadow::after { top: calc(var(--shadow-cutoff-fix) - 0.875em); opacity: 1; } .glass-button-wrap:has(.glass-button:active) .glass-button-shadow { filter: blur(clamp(2px, 0.125em, 12px)); } .glass-button-wrap:has(.glass-button:active) .glass-button-shadow::after { top: calc(var(--shadow-cutoff-fix) - 0.5em); opacity: 0.75; } .glass-button-wrap:has(.glass-button:active) .glass-button-text { text-shadow: 0.025em 0.25em 0.05em oklch(from var(--foreground) l c h / 12%); } .glass-button-wrap:has(.glass-button:active) .glass-button { box-shadow: inset 0 0.125em 0.125em oklch(from var(--foreground) l c h / 5%), inset 0 -0.125em 0.125em oklch(from var(--background) l c h / 50%), 0 0.125em 0.125em -0.125em oklch(from var(--foreground) l c h / 20%), 0 0 0.1em 0.25em inset oklch(from var(--background) l c h / 20%), 0 0.225em 0.05em 0 oklch(from var(--foreground) l c h / 5%), 0 0.25em 0 0 oklch(from var(--background) l c h / 75%), inset 0 0.25em 0.05em 0 oklch(from var(--foreground) l c h / 15%); } @media (hover: none) and (pointer: coarse) { .glass-button::after, .glass-button:hover::after, .glass-button:active::after { --angle-1: -75deg; } .glass-button .glass-button-text::after, .glass-button:active .glass-button-text::after { --angle-2: -45deg; } }

            .glass-input-wrap { position: relative; z-index: 2; transform-style: preserve-3d; border-radius: 9999px; } .glass-input { display: flex; position: relative; width: 100%; align-items: center; gap: 0.5rem; border-radius: 9999px; padding: 0.25rem; -webkit-tap-highlight-color: transparent; backdrop-filter: blur(clamp(1px, 0.125em, 4px)); transition: all 400ms cubic-bezier(0.25, 1, 0.5, 1); background: linear-gradient(-75deg, oklch(from var(--background) l c h / 5%), oklch(from var(--background) l c h / 20%), oklch(from var(--background) l c h / 5%)); box-shadow: inset 0 0.125em 0.125em oklch(from var(--foreground) l c h / 5%), inset 0 -0.125em 0.125em oklch(from var(--background) l c h / 50%), 0 0.25em 0.125em -0.125em oklch(from var(--foreground) l c h / 20%), 0 0 0.1em 0.25em inset oklch(from var(--background) l c h / 20%), 0 0 0 0 oklch(from var(--background) l c h); } .glass-input-wrap:focus-within .glass-input { backdrop-filter: blur(0.01em); box-shadow: inset 0 0.125em 0.125em oklch(from var(--foreground) l c h / 5%), inset 0 -0.125em 0.125em oklch(from var(--background) l c h / 50%), 0 0.15em 0.05em -0.1em oklch(from var(--foreground) l c h / 25%), 0 0 0.05em 0.1em inset oklch(from var(--background) l c h / 50%), 0 0 0 0 oklch(from var(--background) l c h); } .glass-input::after { content: ""; position: absolute; z-index: 1; inset: 0; border-radius: 9999px; width: calc(100% + clamp(1px, 0.0625em, 4px)); height: calc(100% + clamp(1px, 0.0625em, 4px)); top: calc(0% - clamp(1px, 0.0625em, 4px) / 2); left: calc(0% - clamp(1px, 0.0625em, 4px) / 2); padding: clamp(1px, 0.0625em, 4px); box-sizing: border-box; background: conic-gradient(from var(--angle-1) at 50% 50%, oklch(from var(--foreground) l c h / 50%) 0%, transparent 5% 40%, oklch(from var(--foreground) l c h / 50%) 50%, transparent 60% 95%, oklch(from var(--foreground) l c h / 50%) 100%), linear-gradient(180deg, oklch(from var(--background) l c h / 50%), oklch(from var(--background) l c h / 50%)); mask: linear-gradient(#000 0 0) content-box, linear-gradient(#000 0 0); mask-composite: exclude; transition: all 400ms cubic-bezier(0.25, 1, 0.5, 1), --angle-1 500ms ease; box-shadow: inset 0 0 0 calc(clamp(1px, 0.0625em, 4px) / 2) oklch(from var(--background) l c h / 50%); pointer-events: none; } .glass-input-wrap:focus-within .glass-input::after { --angle-1: -125deg; } .glass-input-text-area { position: absolute; inset: 0; border-radius: 9999px; pointer-events: none; } .glass-input-text-area::after { content: ""; display: block; position: absolute; width: calc(100% - clamp(1px, 0.0625em, 4px)); height: calc(100% - clamp(1px, 0.0625em, 4px)); top: calc(0% + clamp(1px, 0.0625em, 4px) / 2); left: calc(0% + clamp(1px, 0.0625em, 4px) / 2); box-sizing: border-box; border-radius: 9999px; overflow: clip; background: linear-gradient(var(--angle-2), transparent 0%, oklch(from var(--background) l c h / 50%) 40% 50%, transparent 55%); z-index: 3; mix-blend-mode: screen; pointer-events: none; background-size: 200% 200%; background-position: 0% 50%; transition: background-position calc(400ms * 1.25) cubic-bezier(0.25, 1, 0.5, 1), --angle-2 calc(400ms * 1.25) cubic-bezier(0.25, 1, 0.5, 1); } .glass-input-wrap:focus-within .glass-input-text-area::after { background-position: 25% 50%; }

        `}</style>

            <Confetti ref={confettiRef} manualstart className="fixed top-0 left-0 w-full h-full pointer-events-none z-[999]" />

            <Modal />


            <div className={cn("flex w-full flex-1 h-full items-center justify-center bg-card", "relative overflow-hidden")}>

                <div className="absolute inset-0 z-0"><GradientBackground /></div>
                <div className="absolute inset-0 z-0 bg-black/70"></div>

                <div id="clerk-captcha" />

                <fieldset disabled={modalStatus !== 'closed'} className="relative z-10 flex flex-col items-center gap-8 w-[280px] mx-auto p-4">

                    <AnimatePresence mode="wait">

                        {authStep === "email" && <motion.div key="email-content" initial={{ y: 6, opacity: 0 }} animate={{ y: 0, opacity: 1 }} exit={{ opacity: 0 }} transition={{ duration: 0.3, ease: "easeOut" }} className="w-full flex flex-col items-center gap-4">

                            <BlurFade delay={0} className="w-full flex justify-center"><div className="flex items-center gap-2">{logo}<h1 className="text-base font-bold text-foreground">{brandName}</h1></div></BlurFade>

                            <BlurFade delay={0.25 * 1} className="w-full"><div className="text-center"><p className="font-light text-4xl sm:text-5xl md:text-6xl tracking-tight text-foreground whitespace-nowrap">{authMode === "sign-up" ? "Create account" : "Welcome back"}</p></div></BlurFade>

                            <BlurFade delay={0.25 * 2}><p className="text-sm font-light text-muted-foreground">Continue with</p></BlurFade>

                            <BlurFade delay={0.25 * 3}><div className="flex items-center justify-center gap-4 w-full">

                                <GlassButton
                                    contentClassName="flex items-center justify-center gap-2"
                                    size="sm"
                                    onClick={() => signInWith('oauth_google')}
                                    disabled={!authReady}
                                >
                                    <GoogleIcon />
                                    <span className="font-semibold text-foreground">Google</span>
                                </GlassButton>

                                <GlassButton
                                    contentClassName="flex items-center justify-center gap-2"
                                    size="sm"
                                    onClick={() => signInWith('oauth_github')}
                                    disabled={!authReady}
                                >
                                    <GitHubIcon />
                                    <span className="font-semibold text-foreground">GitHub</span>
                                </GlassButton>

                                <GlassButton
                                    contentClassName="flex items-center justify-center gap-2"
                                    size="sm"
                                    onClick={() => signInWith('oauth_discord')}
                                    disabled={!authReady}
                                >
                                    <DiscordIcon />
                                    <span className="font-semibold text-foreground">Discord</span>
                                </GlassButton>

                            </div></BlurFade>

                            <BlurFade delay={0.25 * 4} className="w-[300px]"><div className="flex items-center w-full gap-2 py-2"><hr className="w-full border-border" /><span className="text-xs font-semibold text-muted-foreground">OR</span><hr className="w-full border-border" /></div></BlurFade>

                        </motion.div>}

                        {authStep === "password" && <motion.div key="password-title" initial={{ y: 6, opacity: 0 }} animate={{ y: 0, opacity: 1 }} exit={{ opacity: 0 }} transition={{ duration: 0.3, ease: "easeOut" }} className="w-full flex flex-col items-center text-center gap-4">

                            <BlurFade delay={0} className="w-full flex justify-center"><div className="flex items-center gap-2">{logo}<h1 className="text-base font-bold text-foreground">{brandName}</h1></div></BlurFade>

                            <BlurFade delay={0.25 * 1} className="w-full"><div className="text-center"><p className="font-serif font-light text-4xl sm:text-5xl tracking-tight text-foreground whitespace-nowrap">{authMode === "sign-up" ? "Choose a password" : "Enter your password"}</p></div></BlurFade>

                            <BlurFade delay={0.25 * 1}><p className="text-sm font-medium text-muted-foreground">{authMode === "sign-up" ? (import.meta.env.DEV ? `Use at least 6 characters. The dev code on the next step is ${DEV_EMAIL_CODE}.` : "Use at least 6 characters. We'll email a code if this address needs to be confirmed.") : "Welcome back! Please enter your password to continue."}</p></BlurFade>

                        </motion.div>}

                        {authStep === "code" && <motion.div key="code-title" initial={{ y: 6, opacity: 0 }} animate={{ y: 0, opacity: 1 }} exit={{ opacity: 0 }} transition={{ duration: 0.3, ease: "easeOut" }} className="w-full flex flex-col items-center text-center gap-4">

                            <BlurFade delay={0} className="w-full flex justify-center"><div className="flex items-center gap-2">{logo}<h1 className="text-base font-bold text-foreground">{brandName}</h1></div></BlurFade>

                            <BlurFade delay={0.25 * 1} className="w-full"><div className="text-center"><p className="font-serif font-light text-4xl sm:text-5xl tracking-tight text-foreground whitespace-nowrap">{import.meta.env.DEV ? "Dev code" : "Check your email"}</p></div></BlurFade>

                            <BlurFade delay={0.25 * 1}><p className="text-sm font-medium text-muted-foreground">{import.meta.env.DEV ? `Type ${DEV_EMAIL_CODE}. This creates the account and signs you in.` : `Enter the code sent to ${email}.`}</p></BlurFade>

                        </motion.div>}

                    </AnimatePresence>



                    <form onSubmit={handleFinalSubmit} className="w-[300px] space-y-6">

                        <AnimatePresence>

                            <motion.div key="email-password-fields" exit={{ opacity: 0, filter: 'blur(4px)' }} transition={{ duration: 0.3, ease: "easeOut" }} className="w-full space-y-6">

                                <BlurFade delay={authStep === 'email' ? 0.25 * 5 : 0} inView={true} className="w-full">

                                    <div className="relative w-full">

                                        <AnimatePresence>

                                            {authStep === "password" && <motion.div initial={{ y: -10, opacity: 0 }} animate={{ y: 0, opacity: 1 }} transition={{ duration: 0.3, delay: 0.4 }} className="absolute -top-6 left-4 z-10"><label className="text-xs text-muted-foreground font-semibold">Email</label></motion.div>}

                                        </AnimatePresence>

                                        <div className="glass-input-wrap w-full"><div className="glass-input">

                                            <span className="glass-input-text-area"></span>

                                            <div className={cn("relative z-10 flex-shrink-0 flex items-center justify-center overflow-hidden transition-all duration-300 ease-in-out", email.length > 20 && authStep === 'email' ? "w-0 px-0" : "w-10 pl-2")}><Mail className="h-5 w-5 text-foreground/80 flex-shrink-0" /></div>

                                            <input type="email" placeholder="Email" value={email} readOnly={authStep !== "email"} onChange={(e) => setEmail(e.target.value)} onKeyDown={handleKeyDown} className={cn("relative z-10 h-full w-0 flex-grow bg-transparent text-foreground placeholder:text-foreground/60 focus:outline-none transition-[padding-right] duration-300 ease-in-out delay-300", isEmailValid && authStep === 'email' ? "pr-2" : "pr-0")} />

                                            <div className={cn("relative z-10 flex-shrink-0 overflow-hidden transition-all duration-300 ease-in-out", isEmailValid && authStep === 'email' ? "w-10 pr-1" : "w-0")}><GlassButton type="button" onClick={handleProgressStep} size="icon" aria-label="Continue with email" contentClassName="text-foreground/80 hover:text-foreground"><ArrowRight className="w-5 h-5" /></GlassButton></div>

                                        </div></div>

                                    </div>

                                    {authStep === 'email' && (
                                        <>
                                            <BlurFade delay={authStep === 'email' ? 0.25 * 6 : 0} inView={true} className="w-full mt-10">
                                                <div className="flex items-center w-full gap-2 py-2">
                                                    <hr className="w-full border-border" />
                                                    <span className="text-xs font-semibold text-muted-foreground">OR</span>
                                                    <hr className="w-full border-border" />
                                                </div>
                                            </BlurFade>
                                            <BlurFade delay={authStep === 'email' ? 0.25 * 7 : 0} inView={true} className="w-full mt-2 flex flex-col items-center gap-3">
                                                <button
                                                    type="button"
                                                    onClick={() => switchAuthMode(authMode === "sign-up" ? "sign-in" : "sign-up")}
                                                    className="text-xs text-muted-foreground hover:text-foreground transition-colors underline-offset-4 hover:underline text-center"
                                                >
                                                    {authMode === "sign-up" ? "Already have an account? Sign in" : "Need an account? Create one with email"}
                                                </button>
                                                {authMode === "sign-in" && (
                                                    <Link
                                                        search={{ projectId: "" }}
                                                        to='/studio'
                                                        className="text-xs text-muted-foreground hover:text-foreground transition-colors underline-offset-4 hover:underline text-center"
                                                    >
                                                        Don't want to create an account?
                                                    </Link>
                                                )}
                                            </BlurFade>
                                        </>
                                    )}

                                </BlurFade>

                                <AnimatePresence>

                                    {authStep === "password" && <BlurFade key="password-field" className="w-full">

                                        <div className="relative w-full">

                                            <AnimatePresence>

                                                {password.length > 0 && <motion.div initial={{ y: -10, opacity: 0 }} animate={{ y: 0, opacity: 1 }} transition={{ duration: 0.3 }} className="absolute -top-6 left-4 z-10"><label className="text-xs text-muted-foreground font-semibold">Password</label></motion.div>}

                                            </AnimatePresence>

                                            <div className="glass-input-wrap w-full"><div className="glass-input">

                                                <span className="glass-input-text-area"></span>

                                                <div className="relative z-10 flex-shrink-0 flex items-center justify-center w-10 pl-2">

                                                    {isPasswordValid ? <button type="button" aria-label="Toggle password visibility" onClick={() => setShowPassword(!showPassword)} className="text-foreground/80 hover:text-foreground transition-colors p-2 rounded-full">{showPassword ? <EyeOff className="w-5 h-5" /> : <Eye className="w-5 h-5" />}</button> : <Lock className="h-5 w-5 text-foreground/80 flex-shrink-0" />}

                                                </div>

                                                <input ref={passwordInputRef} type={showPassword ? "text" : "password"} placeholder="Password" value={password} onChange={(e) => setPassword(e.target.value)} className="relative z-10 h-full w-0 flex-grow bg-transparent text-foreground placeholder:text-foreground/60 focus:outline-none" />

                                                <div className={cn("relative z-10 flex-shrink-0 overflow-hidden transition-all duration-300 ease-in-out", isPasswordValid ? "w-10 pr-1" : "w-0")}><GlassButton type="submit" size="icon" aria-label={authMode === "sign-up" ? "Create account" : "Sign in"} contentClassName="text-foreground/80 hover:text-foreground"><ArrowRight className="w-5 h-5" /></GlassButton></div>

                                            </div></div>

                                        </div>

                                        <BlurFade inView delay={0.2}><button type="button" onClick={handleGoBack} className="mt-4 flex items-center gap-2 text-sm text-foreground/70 hover:text-foreground transition-colors"><ArrowLeft className="w-4 h-4" /> Go back</button></BlurFade>

                                    </BlurFade>}

                                    {authStep === "code" && <BlurFade key="code-field" className="w-full">

                                        <div className="glass-input-wrap w-full"><div className="glass-input">

                                            <span className="glass-input-text-area"></span>

                                            <input
                                                ref={codeInputRef}
                                                type="text"
                                                inputMode="numeric"
                                                autoComplete="one-time-code"
                                                maxLength={6}
                                                placeholder={import.meta.env.DEV ? DEV_EMAIL_CODE : "Email code"}
                                                value={code}
                                                onChange={(e) => setCode(e.target.value.replace(/\D/g, "").slice(0, 6))}
                                                className="relative z-10 h-full w-0 flex-grow bg-transparent px-4 text-foreground placeholder:text-foreground/60 focus:outline-none"
                                            />

                                            <div className={cn("relative z-10 flex-shrink-0 overflow-hidden transition-all duration-300 ease-in-out", isCodeValid ? "w-10 pr-1" : "w-0")}><GlassButton type="submit" size="icon" aria-label="Verify email code" contentClassName="text-foreground/80 hover:text-foreground"><ArrowRight className="w-5 h-5" /></GlassButton></div>

                                        </div></div>

                                        {!import.meta.env.DEV && <button type="button" onClick={() => void handleResendCode()} className="mt-4 text-sm text-foreground/70 hover:text-foreground transition-colors">Resend code</button>}

                                        <BlurFade inView delay={0.2}><button type="button" onClick={handleGoBack} className="mt-4 flex items-center gap-2 text-sm text-foreground/70 hover:text-foreground transition-colors"><ArrowLeft className="w-4 h-4" /> Go back</button></BlurFade>

                                    </BlurFade>}

                                </AnimatePresence>

                            </motion.div>

                        </AnimatePresence>

                    </form>

                </fieldset>

            </div>

        </div>

    );

};
