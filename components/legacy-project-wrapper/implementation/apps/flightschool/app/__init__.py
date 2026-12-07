from flask import Flask, render_template, current_app, session, request, jsonify
from flask_sqlalchemy import SQLAlchemy
from flask_login import LoginManager, current_user
from flask_migrate import Migrate
from flask_mail import Mail
from flask_wtf.csrf import CSRFProtect
from config import config
from datetime import datetime
import os
from pathlib import Path

# Initialize extensions
db = SQLAlchemy()
login_manager = LoginManager()
login_manager.login_view = 'auth.login'
login_manager.login_message_category = 'info'
migrate = Migrate()
mail = Mail()
csrf = CSRFProtect()

def create_app(config_name='default'):
    """Application factory."""
    if config_name == 'e2e':
        from aviation.e2e import isolated_sqlite_path
        run = os.environ.get('AVIATION_E2E_RUN_ID', '')
        database = Path(os.environ.get('AVIATION_E2E_DB', '')).resolve()
        root = Path('/tmp/aviation-e2e').resolve()
        try:
            expected_database = isolated_sqlite_path(root, run)
        except ValueError as error:
            raise RuntimeError('Flight School E2E requires a valid run ID') from error
        if (database != expected_database
                or len(os.environ.get('AVIATION_E2E_SECRET', '')) < 32):
            raise RuntimeError('Flight School E2E requires a tagged, isolated database path')
    app = Flask(__name__)
    app.config.from_object(config[config_name])
    if config_name == 'e2e':
        app.config['AIRCRAFT_UPLOAD_ROOT'] = str(database.parent / run / 'aircraft-images')

    # Apply each owned request boundary before Flask-WTF form parsing.
    from app.aircraft_admission import aircraft_request_admission
    from app.form_admission import bounded_form_request_admission
    from app.request_contracts import recurring_request_admission
    app.before_request(aircraft_request_admission)
    app.before_request(bounded_form_request_admission)
    app.before_request(recurring_request_admission)

    # Initialize extensions
    db.init_app(app)
    login_manager.init_app(app)
    migrate.init_app(app, db)
    mail.init_app(app)
    csrf.init_app(app)

    @app.context_processor
    def inject_datetime():
        return dict(datetime=datetime)

    from app.utils.datetime_utils import as_stored_utc

    @app.template_filter('utc_iso')
    def format_utc_iso(value):
        return as_stored_utc(value).isoformat() if value is not None else ''

    @app.template_filter('datetime')
    def format_datetime(value, format='%Y-%m-%d %H:%M'):
        """Format a datetime object."""
        if value is None:
            return ''
        return value.strftime(format)

    @app.before_request
    def before_request():
        if config_name == 'e2e' and not (request.path == '/api/explain' or request.path.startswith('/api/explain/')):
            from aviation.e2e import verify_e2e_headers
            try:
                signed_run = verify_e2e_headers('flightschool', request.headers,
                                                os.environ.get('AVIATION_E2E_SECRET'))
                if signed_run != run:
                    return jsonify({'error': 'E2E credential required'}), 403
            except ValueError:
                return jsonify({'error': 'Invalid E2E credential'}), 403
        if '_id' not in session:
            session['_id'] = os.urandom(16).hex()
            session.modified = True

    @app.after_request
    def after_request(response):
        # Ensure session is saved
        session.modified = True
        return response

    # Register blueprints
    from app.routes import main as main_blueprint
    from app.routes import auth as auth_blueprint
    from app.routes import booking as booking_blueprint
    from app.routes import instructor as instructor_blueprint
    from app.routes import admin as admin_blueprint
    from app.routes import settings as settings_blueprint
    from app.routes import flight as flight_blueprint
    from app.routes.api_settings import api_settings_bp

    app.register_blueprint(main_blueprint.main_bp)
    app.register_blueprint(auth_blueprint.auth_bp, url_prefix='/auth')
    app.register_blueprint(booking_blueprint.booking_bp)
    from app.routes.bounded_forms import bounded_forms_bp
    app.register_blueprint(bounded_forms_bp)
    app.register_blueprint(instructor_blueprint.instructor_bp)
    app.register_blueprint(admin_blueprint.admin_bp, url_prefix='/admin')
    app.register_blueprint(settings_blueprint.settings_bp, url_prefix='/settings')
    app.register_blueprint(flight_blueprint.flight_bp)
    app.register_blueprint(api_settings_bp)
    from aviation.explanation import create_explanation_blueprint
    explanation = create_explanation_blueprint('flightschool',
        authorize=lambda: bool(current_user.is_authenticated))
    # The SDK checks JSON requests, result tokens and callback nonces. Session
    # authentication above applies to normal user data; RCC callbacks have no CSRF cookie.
    csrf.exempt(explanation)
    app.register_blueprint(explanation)

    if config_name == 'e2e':
        @app.route('/__e2e/status')
        def e2e_status():
            from sqlalchemy import text
            with db.engine.connect() as connection:
                count = connection.execute(text('SELECT count(*) FROM users WHERE is_test_data=1 '
                                                'AND test_run_id=:run'), {'run': run}).scalar_one()
                waitlist_count = connection.execute(text('SELECT count(*) FROM waitlist_entry WHERE is_test_data=1 '
                                                         'AND test_run_id=:run'), {'run': run}).scalar_one()
            return jsonify({'count': count, 'waitlist_count': waitlist_count,
                            'is_test_data': True, 'test_run_id': run})

        @app.route('/__e2e/routes')
        def e2e_routes():
            return jsonify({'routes': sorted(str(rule) for rule in app.url_map.iter_rules()
                                            if 'GET' in rule.methods and rule.endpoint != 'static'),
                            'is_test_data': True, 'test_run_id': run})

    # Exempt the settings API from CSRF protection (JSON API, not form-based).
    csrf.exempt(api_settings_bp)

    @app.errorhandler(404)
    def not_found_error(error):
        return render_template('errors/404.html'), 404

    @app.errorhandler(500)
    def internal_error(error):
        db.session.rollback()
        return render_template('errors/500.html'), 500

    return app

# Import models after db is defined to avoid circular imports
from app.models import User

@login_manager.user_loader
def load_user(id):
    """Load user from database."""
    current_app.logger.debug(f"Loading user with ID: {id}")
    user = db.session.get(User, int(id))
    if user:
        msg = (
            f"Loaded user: {user}, "
            f"Role: {user.role}, "
            f"Is Admin: {user.is_admin}"
        )
        current_app.logger.debug(msg)
    else:
        current_app.logger.debug("User not found")
    return user
