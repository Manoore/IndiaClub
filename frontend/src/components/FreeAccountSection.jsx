import React from "react";
import { Link } from "react-router-dom";

// "Not ready to join?" The same section on the main Membership page and on Regular Membership
export default function FreeAccountSection({ isAuthed, free, onJoin }) {
  const button = "rounded-lg px-[22px] py-3 text-[15px] font-semibold text-center transition-colors border border-[#7A1C1C] text-[#7A1C1C] hover:bg-[#7A1C1C] hover:text-white";
  return (
    <section className="px-6 pt-2 pb-10 text-[#2A221D]" data-testid="free-member-section">
      <div className="max-w-[1120px] mx-auto bg-[#F3EBDF] border border-dashed border-[#CDBBA6] rounded-[14px] p-6 sm:p-8 grid lg:grid-cols-[1.1fr_1fr_auto] gap-7 lg:gap-12 items-center">
        <div>
          <p className="text-[13px] tracking-[2px] uppercase font-semibold text-[#7A6D62]">Free account</p>
          <h3 className="mt-2.5 font-display font-semibold text-[26px] leading-tight">Not ready to join? Start with a free account.</h3>
          <p className="mt-2.5 text-[15px] leading-[1.6] text-[#5C5048]">Members save on every ticket and cover their whole family. Upgrade any time from your account.</p>
        </div>
        <ul className="list-disc pl-5 space-y-2 text-[15px] leading-normal">
          <li>Buy event tickets in minutes</li>
          <li>All your tickets and QR codes in one place</li>
          <li>Faster checkout with your details saved</li>
          <li>Browse <Link to="/classified" className="text-[#7A1C1C] underline underline-offset-2">classified ads</Link> and contact sellers</li>
        </ul>
        {isAuthed
          ? <Link to="/member/dashboard" className={button}>Go to my account</Link>
          : <button type="button" disabled={!free} onClick={() => onJoin(free)} className={button} data-testid="join-free">Create a free account</button>}
      </div>
    </section>
  );
}
