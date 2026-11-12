import { createServerFn } from "@tanstack/react-start";

export const DEV_EMAIL_CODE = "012345";

type DevEmailCodeInput = {
	email: string;
	password: string;
	code: string;
};

function validateDevEmailCode(input: unknown): DevEmailCodeInput {
	if (!input || typeof input !== "object") {
		throw new Error("Missing email code.");
	}

	const data = input as Partial<DevEmailCodeInput>;
	const email = typeof data.email === "string" ? data.email.trim().toLowerCase() : "";
	const password = typeof data.password === "string" ? data.password : "";
	const code = typeof data.code === "string" ? data.code.trim() : "";

	if (!/^\S+@\S+\.\S+$/.test(email)) {
		throw new Error("Enter a valid email.");
	}
	if (!password) {
		throw new Error("Enter a password.");
	}
	if (code !== DEV_EMAIL_CODE) {
		throw new Error("Invalid code.");
	}

	return { email, password, code };
}

export const devSignInWithEmailCode = createServerFn({ method: "POST" })
	.validator(validateDevEmailCode)
	.handler(async ({ data }) => {
		// Live Clerk keys and production servers must never accept this shortcut.
		if (process.env.NODE_ENV === "production") {
			throw new Error("Dev email code is disabled.");
		}

		const secretKey = process.env.CLERK_SECRET_KEY;
		if (!secretKey?.startsWith("sk_test_")) {
			throw new Error("Dev email code only works with a Clerk test secret key.");
		}

		const { createClerkClient } = await import("@clerk/backend");
		const { isClerkAPIResponseError } = await import("@clerk/backend/errors");
		const clerk = createClerkClient({ secretKey });

		const existing = await clerk.users.getUserList({
			emailAddress: [data.email],
			limit: 10,
		});
		let user = existing.data.find((candidate) =>
			candidate.emailAddresses.some(
				(address) => address.emailAddress.toLowerCase() === data.email,
			),
		);

		if (!user) {
			try {
				user = await clerk.users.createUser({
					emailAddress: [data.email],
					password: data.password,
					skipPasswordChecks: true,
					skipLegalChecks: true,
				});
			} catch (error) {
				const taken =
					isClerkAPIResponseError(error) &&
					error.errors.some((item) => item.code === "form_identifier_exists");
				if (!taken) {
					const message = isClerkAPIResponseError(error)
						? error.errors.map((item) => item.longMessage || item.message).join(" ")
						: error instanceof Error
							? error.message
							: "Could not create the dev user.";
					throw new Error(message);
				}

				const retry = await clerk.users.getUserList({
					emailAddress: [data.email],
					limit: 10,
				});
				user = retry.data.find((candidate) =>
					candidate.emailAddresses.some(
						(address) => address.emailAddress.toLowerCase() === data.email,
					),
				);
				if (!user) {
					throw new Error(
						"That email is held by an unfinished sign-up. Try a different email.",
					);
				}
			}
		}

		const signInToken = await clerk.signInTokens.createSignInToken({
			userId: user.id,
			expiresInSeconds: 60 * 10,
		});

		return { ticket: signInToken.token };
	});
