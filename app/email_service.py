import html as html_lib
import logging
import smtplib
from email.message import EmailMessage

from .config import settings

logger = logging.getLogger("staging_store.email")


def format_money(minor: int, currency: str = "INR") -> str:
    symbol = {"INR": "₹", "USD": "$", "EUR": "€"}.get(currency.upper(), f"{currency} ")
    return f"{symbol}{minor / 100:,.2f}"


def send_email(to_email: str, subject: str, text_body: str, html_body: str | None = None) -> None:
    if settings.email_mode == "log":
        logger.info(
            "email_logged",
            extra={
                "structured": {
                    "event": "email_logged",
                    "to": to_email,
                    "subject": subject,
                }
            },
        )
        return

    msg = EmailMessage()
    msg["From"] = settings.smtp_from
    msg["To"] = to_email
    msg["Subject"] = subject
    msg.set_content(text_body)
    if html_body:
        msg.add_alternative(html_body, subtype="html")

    with smtplib.SMTP(settings.smtp_host, settings.smtp_port, timeout=10) as smtp:
        if settings.smtp_user and settings.smtp_password:
            smtp.starttls()
            smtp.login(settings.smtp_user, settings.smtp_password)
        smtp.send_message(msg)

    logger.info(
        "email_sent",
        extra={
            "structured": {
                "event": "email_sent",
                "to": to_email,
                "subject": subject,
                "smtp_host": settings.smtp_host,
            }
        },
    )


def send_order_receipt(
    to_email: str,
    order_id: int,
    currency: str,
    total_minor: int,
    items: list[dict],
    provider_ref: str | None = None,
) -> None:
    subject = f"Order #{order_id} confirmed — Staging Store"
    lines = [
        f"Thank you for your order #{order_id}.",
        "",
        "Items:",
    ]
    rows_html = []
    for item in items:
        line_total = item["unit_price_minor"] * item["quantity"]
        lines.append(
            f"  - {item['name']} x{item['quantity']}  {format_money(line_total, currency)}"
        )
        safe_name = html_lib.escape(str(item["name"]))
        rows_html.append(
            f"<tr><td style='padding:8px 0;border-bottom:1px solid #e5e7eb'>{safe_name}</td>"
            f"<td style='padding:8px 0;border-bottom:1px solid #e5e7eb;text-align:center'>{item['quantity']}</td>"
            f"<td style='padding:8px 0;border-bottom:1px solid #e5e7eb;text-align:right'>{format_money(line_total, currency)}</td></tr>"
        )
    lines.extend([
        "",
        f"Total paid: {format_money(total_minor, currency)}",
        f"Payment reference: {provider_ref or 'N/A'}",
        "",
        "We will notify you when your order ships.",
    ])
    html = f"""
    <div style="font-family:Inter,Arial,sans-serif;max-width:560px;margin:0 auto;color:#1c1917">
      <h2 style="margin-bottom:4px">Order #{order_id} Confirmed</h2>
      <p style="color:#57534e;margin-top:0">Thank you for shopping with Staging Store.</p>
      <table style="width:100%;border-collapse:collapse;margin:20px 0">
        <thead>
          <tr style="border-bottom:2px solid #1c1917;text-align:left">
            <th style="padding:8px 0">Item</th>
            <th style="padding:8px 0;text-align:center">Qty</th>
            <th style="padding:8px 0;text-align:right">Total</th>
          </tr>
        </thead>
        <tbody>{''.join(rows_html)}</tbody>
      </table>
      <p style="font-size:16px;font-weight:600;text-align:right">Total paid: {format_money(total_minor, currency)}</p>
      <p style="font-size:12px;color:#78716c">Payment reference: {provider_ref or 'N/A'}</p>
    </div>
    """
    send_email(to_email, subject, "\n".join(lines), html)


def send_order_status_update(
    to_email: str,
    order_id: int,
    state: str,
    tracking_number: str | None = None,
) -> None:
    subject = f"Order #{order_id} update: {state.title()} — Staging Store"
    body_lines = [
        f"Your order #{order_id} is now {state.upper()}.",
    ]
    if tracking_number:
        body_lines.append(f"Tracking number: {tracking_number}")
    body_lines.append("Sign in to your account to view live order details.")
    html = f"""
    <div style="font-family:Inter,Arial,sans-serif;max-width:560px;margin:0 auto;color:#1c1917">
      <h2>Order #{order_id} Update</h2>
      <p>Your order status has changed to <strong>{state.upper()}</strong>.</p>
      {f"<p>Tracking number: <code>{html_lib.escape(tracking_number)}</code></p>" if tracking_number else ""}
      <p style="color:#57534e">Sign in to your Staging Store account to track your shipment.</p>
    </div>
    """
    send_email(to_email, subject, "\n".join(body_lines), html)
