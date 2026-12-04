import { useEffect, useMemo, useState } from 'react';
import {
  CheckCircle2,
  Clock3,
  Headphones,
  Mail,
  MessageCircle,
  Search,
  UserRound,
} from 'lucide-react';
import {
  collection,
  doc,
  onSnapshot,
  query,
  serverTimestamp,
  updateDoc,
} from 'firebase/firestore';
import toast from 'react-hot-toast';

import { db } from '../firebase';

import './SupportTickets.css';

const statuses = ['Pending', 'In Progress', 'Resolved'];

const getDate = (value) => {
  if (!value) return null;
  if (value?.toDate) return value.toDate();

  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? null : date;
};

const formatDate = (value) => {
  const date = getDate(value);
  return date
    ? date.toLocaleString('en-IN', {
        day: '2-digit',
        month: 'short',
        year: 'numeric',
        hour: '2-digit',
        minute: '2-digit',
      })
    : 'Timestamp pending';
};

const getWhatsAppNumber = (phone) => {
  const normalizedPhone = String(phone || '').trim().replace(/[\s().-]/g, '');
  let internationalNumber = normalizedPhone;

  if (internationalNumber.startsWith('00')) {
    internationalNumber = `+${internationalNumber.slice(2)}`;
  } else if (/^[6-9]\d{9}$/.test(internationalNumber)) {
    internationalNumber = `+91${internationalNumber}`;
  } else if (/^0[6-9]\d{9}$/.test(internationalNumber)) {
    internationalNumber = `+91${internationalNumber.slice(1)}`;
  } else if (/^91[6-9]\d{9}$/.test(internationalNumber)) {
    internationalNumber = `+${internationalNumber}`;
  }

  const digits = internationalNumber.replace(/^\+/, '');
  if (!/^\+\d{8,15}$/.test(internationalNumber) || digits.startsWith('0')) {
    return '';
  }

  return digits;
};

const getValidCustomerEmail = (email) => {
  const normalizedEmail = String(email || '').trim();
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(normalizedEmail)
    ? normalizedEmail
    : '';
};

const getGmailComposeUrl = (ticket) => {
  const customerEmail = getValidCustomerEmail(ticket.email);
  if (!customerEmail) return '';

  const ticketId = ticket.ticketId || ticket.id;
  const customerName = String(ticket.customerName || 'there').trim();
  const subject = `MAISON Support – ${ticketId}`;
  const body = [
    `Hello ${customerName},`,
    '',
    `Thank you for contacting MAISON. We have received your support request (Ticket ID: ${ticketId}) and are happy to help.`,
    '',
    'Please add your response here.',
    '',
    'Best regards,',
    'MAISON Support Team',
  ].join('\n');

  return `https://mail.google.com/mail/?view=cm&fs=1&to=${encodeURIComponent(customerEmail)}&su=${encodeURIComponent(subject)}&body=${encodeURIComponent(body)}`;
};

function SupportTickets() {
  const [tickets, setTickets] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [searchTerm, setSearchTerm] = useState('');
  const [statusFilter, setStatusFilter] = useState('All');
  const [busyId, setBusyId] = useState('');

  useEffect(() => {
    const ticketsQuery = query(collection(db, 'supportTickets'));

    return onSnapshot(
      ticketsQuery,
      (snapshot) => {
        const nextTickets = snapshot.docs
          .map((ticketDocument) => ({
            id: ticketDocument.id,
            ...ticketDocument.data(),
          }))
          .sort((first, second) =>
            (getDate(second.createdAt)?.getTime() || 0) -
            (getDate(first.createdAt)?.getTime() || 0)
          );

        setTickets(nextTickets);
        setLoading(false);
        setError('');
      },
      (firebaseError) => {
        console.error('Support tickets loading error:', firebaseError);
        setError('Unable to load support tickets. Confirm administrator access.');
        setLoading(false);
      }
    );
  }, []);

  const filteredTickets = useMemo(() => {
    const search = searchTerm.trim().toLowerCase();

    return tickets.filter((ticket) => {
      const searchable = [
        ticket.ticketId,
        ticket.customerName,
        ticket.email,
        ticket.phone,
        ticket.description,
      ].join(' ').toLowerCase();

      return (
        (statusFilter === 'All' || ticket.status === statusFilter) &&
        (!search || searchable.includes(search))
      );
    });
  }, [searchTerm, statusFilter, tickets]);

  const updateStatus = async (ticket, status) => {
    if (busyId === ticket.id || ticket.status === status) return;

    try {
      setBusyId(ticket.id);
      await updateDoc(doc(db, 'supportTickets', ticket.id), {
        status,
        updatedAt: serverTimestamp(),
        resolvedAt: status === 'Resolved' ? serverTimestamp() : null,
      });
      toast.success(`Ticket marked ${status}.`);
    } catch (firebaseError) {
      console.error('Support ticket status update error:', firebaseError);
      toast.error('Unable to update this ticket.');
    } finally {
      setBusyId('');
    }
  };

  return (
    <div className="support-tickets-page">
      <header className="support-tickets-header">
        <div>
          <span className="support-tickets-eyebrow">CUSTOMER CARE</span>
          <h1>Support Tickets</h1>
          <p>Review customer requests and coordinate human support.</p>
        </div>
        <div className="support-tickets-icon"><Headphones size={27} /></div>
      </header>

      <div className="support-ticket-stats">
        {statuses.map((status) => (
          <div className="support-ticket-stat" key={status}>
            {status === 'Pending' ? <Clock3 size={19} /> : <CheckCircle2 size={19} />}
            <span>{status}</span>
            <strong>{tickets.filter((ticket) => ticket.status === status).length}</strong>
          </div>
        ))}
      </div>

      <section className="support-tickets-panel">
        <div className="support-tickets-toolbar">
          <label className="support-ticket-search">
            <Search size={17} />
            <input
              type="search"
              placeholder="Search tickets, customers or issues..."
              value={searchTerm}
              onChange={(event) => setSearchTerm(event.target.value)}
            />
          </label>
          <div className="support-ticket-filters">
            {['All', ...statuses].map((status) => (
              <button
                type="button"
                className={statusFilter === status ? 'active' : ''}
                onClick={() => setStatusFilter(status)}
                key={status}
              >
                {status}
              </button>
            ))}
          </div>
        </div>

        {loading ? (
          <div className="support-tickets-empty">Loading support tickets...</div>
        ) : error ? (
          <div className="support-tickets-empty is-error">{error}</div>
        ) : filteredTickets.length === 0 ? (
          <div className="support-tickets-empty">No support tickets match this view.</div>
        ) : (
          <div className="support-ticket-list">
            {filteredTickets.map((ticket) => {
              const whatsappNumber = getWhatsAppNumber(ticket.phone);
              const gmailComposeUrl = getGmailComposeUrl(ticket);
              return (
                <article className="support-ticket-card" key={ticket.id}>
                  <div className="support-ticket-card-topline">
                    <div>
                      <span className="support-ticket-id">{ticket.ticketId}</span>
                      <h2>{ticket.customerName}</h2>
                    </div>
                    <span className={`support-ticket-status status-${String(ticket.status || 'Pending').toLowerCase().replace(/\s+/g, '-')}`}>
                      {ticket.status}
                    </span>
                  </div>

                  <div className="support-ticket-contact">
                    <span><Mail size={14} /> {ticket.email}</span>
                    <span><MessageCircle size={14} /> {ticket.phone}</span>
                    <span><Clock3 size={14} /> {formatDate(ticket.createdAt)}</span>
                  </div>

                  <p className="support-ticket-description">{ticket.description}</p>

                  <div className="support-ticket-actions">
                    <a
                      href={gmailComposeUrl || undefined}
                      target={gmailComposeUrl ? '_blank' : undefined}
                      rel={gmailComposeUrl ? 'noreferrer' : undefined}
                      aria-disabled={!gmailComposeUrl}
                      onClick={(event) => {
                        if (!gmailComposeUrl) {
                          event.preventDefault();
                          toast.error('This ticket does not have a valid customer email address.');
                        }
                      }}
                    >
                      <Mail size={15} /> Email Customer
                    </a>
                    <a
                      href={whatsappNumber ? `https://wa.me/${whatsappNumber}?text=${encodeURIComponent(`Hello ${ticket.customerName}, this is MAISON support regarding ${ticket.ticketId}.`)}` : undefined}
                      target={whatsappNumber ? '_blank' : undefined}
                      rel={whatsappNumber ? 'noreferrer' : undefined}
                      aria-disabled={!whatsappNumber}
                      onClick={(event) => {
                        if (!whatsappNumber) {
                          event.preventDefault();
                          toast.error('Invalid phone number. Please check the customer\'s contact number.');
                        }
                      }}
                    >
                      <MessageCircle size={15} /> WhatsApp Customer
                    </a>
                    <label>
                      <UserRound size={15} />
                      <select
                        value={ticket.status}
                        disabled={busyId === ticket.id}
                        onChange={(event) => updateStatus(ticket, event.target.value)}
                        aria-label={`Update status for ${ticket.ticketId}`}
                      >
                        {statuses.map((status) => <option key={status}>{status}</option>)}
                      </select>
                    </label>
                  </div>
                </article>
              );
            })}
          </div>
        )}
      </section>
    </div>
  );
}

export default SupportTickets;
