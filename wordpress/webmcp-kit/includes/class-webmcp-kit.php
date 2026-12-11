<?php
/**
 * WebMCP Kit: settings, the search form filter and the front-end script.
 *
 * Nothing is exposed until an administrator turns it on. Forms that send data are never
 * auto-submitted: the agent fills them in and the visitor presses the button.
 *
 * @package WebMCPKit
 */

defined( 'ABSPATH' ) || exit;

/**
 * Plugin logic. Static methods keep it simple to hook and to test.
 */
final class WebMCP_Kit {

	const VERSION     = '0.1.0';
	const OPTION      = 'webmcp_kit_settings';
	const GROUP       = 'webmcp_kit';
	const PAGE        = 'webmcp-kit';
	const HANDLE      = 'webmcp-kit';
	const CAPABILITY  = 'manage_options';
	const MAX_FORMS   = 10;
	const SEARCH_TOOL = 'searchSite';
	const KINDS       = array( 'search', 'contact', 'booking', 'custom' );
	const MODES       = array( 'declarative', 'imperative' );
	const DEFAULT_NAMES = array(
		'search'  => 'searchSite',
		'contact' => 'sendContactMessage',
		'booking' => 'requestBooking',
	);
	const NAME_RE     = '/^[A-Za-z][A-Za-z0-9_-]{0,29}$/';
	// CSS selector characters only, including the > combinator. No < { } ; \ / @ or `. The output is escaped as well:
	// esc_attr() on the settings page and JSON_HEX_TAG in the inline script.
	const SELECTOR_RE  = '/^[A-Za-z0-9_\-#.\s+~>:()\[\]="\'*^$|,]+$/';
	const MAX_SELECTOR = 200;
	const MAX_DESC     = 500;
	// Attributes that turn a form into a tool. Removed from content written by people who may not post unfiltered HTML.
	// A slash also separates attributes in HTML (<form/data-webmcp=x>), and so does the closing quote of the previous value.
	const MARKER_ATTR_RE = '/(?:[\s\/]+|(?<=["\']))(?:data-webmcp[a-z0-9_-]*|toolname|tooldescription|toolautosubmit|toolparamdescription)(?:\s*=\s*(?:"[^"]*"|\'[^\']*\'|[^\s"\'>]+)|(?=[\s\/>]))/i';
	// One start tag; quoted values may contain ">".
	const START_TAG_RE = '/<[a-z](?:"[^"]*"|\'[^\']*\'|[^\'">])*>/i';
	// Attribute names that turn a form into a tool, now or in a later version of WebMCP.
	const MARKER_NAME_RE = '/^(?:data-webmcp|tool)/';
	// Elements whose content a browser reads as text, not as tags, until the matching end tag.
	const RAW_TEXT_TAGS = array( 'script', 'style', 'xmp', 'iframe', 'noembed', 'noframes', 'noscript', 'textarea', 'title' );
	const HTML_SPACE    = " \t\n\f\r";

	/**
	 * Main plugin file, for URLs.
	 *
	 * @var string
	 */
	private static $file = '';

	/**
	 * Register hooks.
	 *
	 * @param string $file Main plugin file.
	 */
	public static function init( string $file ): void {
		self::$file = $file;
		add_action( 'admin_menu', array( self::class, 'admin_menu' ) );
		add_action( 'admin_init', array( self::class, 'register_settings' ) );
		add_action( 'wp_enqueue_scripts', array( self::class, 'enqueue' ) );
		add_filter( 'get_search_form', array( self::class, 'filter_search_form' ), 20, 1 );
		add_filter( 'render_block_core/search', array( self::class, 'filter_search_form' ), 20, 1 );
		add_filter( 'plugin_action_links_' . plugin_basename( $file ), array( self::class, 'action_links' ) );
		add_filter( 'content_save_pre', array( self::class, 'filter_saved_content' ), 20, 1 );
		add_filter( 'excerpt_save_pre', array( self::class, 'filter_saved_content' ), 20, 1 );
		add_filter( 'the_content', array( self::class, 'filter_post_content' ), 1, 1 );
		add_filter( 'comment_text', array( self::class, 'strip_markers' ), 1, 1 );
		add_filter( 'pre_comment_content', array( self::class, 'strip_markers' ), 1, 1 );
	}

	/**
	 * Remove the attributes that turn forms into tools (every name that starts with data-webmcp or
	 * tool, such as toolname, tooldescription, toolautosubmit and toolparamdescription) from HTML.
	 *
	 * @param mixed $html HTML.
	 * @return mixed
	 */
	public static function strip_markers( $html ) {
		if ( ! is_string( $html ) || '' === $html ) {
			return $html;
		}
		// First pass: read tags and attributes as the HTML standard's tokenizer does, so that an
		// unquoted value with a quote in it (a=b"c) cannot hide a real attribute. Second pass: the
		// older pattern, which also removes marker-like text inside attribute values. Each pass only
		// removes, so the result has no attribute that either reading finds.
		return (string) preg_replace_callback(
			self::START_TAG_RE,
			static fn( array $m ): string => (string) preg_replace( self::MARKER_ATTR_RE, '', $m[0] ),
			self::strip_marker_attributes( $html )
		);
	}

	/**
	 * Remove marker attributes from every start tag, reading the HTML the way a browser does.
	 *
	 * @param string $html HTML.
	 */
	private static function strip_marker_attributes( string $html ): string {
		$len    = strlen( $html );
		$out    = '';
		$copied = 0;
		$i      = 0;
		while ( $i < $len ) {
			$lt = strpos( $html, '<', $i );
			if ( false === $lt ) {
				break;
			}
			$next = $html[ $lt + 1 ] ?? '';
			if ( '!' === $next && '<!--' === substr( $html, $lt, 4 ) ) {
				$i = self::comment_end( $html, $lt + 4 );
				continue;
			}
			if ( '!' === $next || '?' === $next ) {
				$i = self::after_char( $html, '>', $lt );
				continue;
			}
			$end_tag = '/' === $next;
			$name_at = $lt + ( $end_tag ? 2 : 1 );
			if ( ! ctype_alpha( $html[ $name_at ] ?? '' ) ) {
				// "</" followed by anything but a letter is a bogus comment; "<" alone is text.
				$i = $end_tag ? self::after_char( $html, '>', $lt ) : $lt + 1;
				continue;
			}
			list( $name, $remove, $i ) = self::read_tag( $html, $name_at );
			if ( $end_tag ) {
				continue;
			}
			foreach ( $remove as list( $from, $to ) ) {
				$out   .= substr( $html, $copied, $from - $copied );
				$copied = $to;
			}
			if ( 'plaintext' === $name ) {
				break;
			}
			if ( in_array( $name, self::RAW_TEXT_TAGS, true ) ) {
				$i = self::raw_text_end( $html, $i, $name );
			}
		}
		return $out . substr( $html, $copied );
	}

	/**
	 * Read one tag from its name to its ">". Returns the lower-case name, the byte ranges of the
	 * marker attributes (each with the space or slash before it) and the offset after the tag.
	 *
	 * @param string $h  HTML.
	 * @param int    $at Offset of the first letter of the tag name.
	 */
	private static function read_tag( string $h, int $at ): array {
		$len  = strlen( $h );
		$stop = self::HTML_SPACE . '/>';
		$i    = $at + strcspn( $h, $stop, $at );
		$name = strtolower( substr( $h, $at, $i - $at ) );
		$out  = array();
		$prev = $i;
		while ( true ) {
			// Before an attribute name: spaces, and slashes that do not end the tag, are skipped.
			while ( $i < $len && ( false !== strpos( self::HTML_SPACE, $h[ $i ] ) || ( '/' === $h[ $i ] && '>' !== ( $h[ $i + 1 ] ?? '' ) ) ) ) {
				++$i;
			}
			if ( $i >= $len ) {
				return array( $name, $out, $len );
			}
			if ( '/' === $h[ $i ] ) {
				++$i;
			}
			if ( '>' === $h[ $i ] ) {
				return array( $name, $out, $i + 1 );
			}
			// The attribute name. Its first character may be "=".
			$start = $i;
			$i     = $i + 1 + strcspn( $h, self::HTML_SPACE . '/>=', $i + 1 );
			$attr  = strtolower( substr( $h, $start, $i - $start ) );
			$end   = $i;
			$j     = $i + strspn( $h, self::HTML_SPACE, $i );
			if ( $j < $len && '=' === $h[ $j ] ) {
				$j = $j + 1 + strspn( $h, self::HTML_SPACE, $j + 1 );
				$c = $h[ $j ] ?? '';
				if ( '"' === $c || "'" === $c ) {
					$end = self::after_char( $h, $c, $j + 1 );
				} elseif ( '>' === $c ) {
					$end = $j;
				} else {
					$end = $j + strcspn( $h, self::HTML_SPACE . '>', $j );
				}
				$i = $end;
			}
			if ( preg_match( self::MARKER_NAME_RE, $attr ) ) {
				$out[] = array( $prev, $end );
			}
			$prev = $end;
		}
	}

	/**
	 * Offset after the next $char at or after $from, or the end of the string.
	 *
	 * @param string $h    HTML.
	 * @param string $char One character.
	 * @param int    $from Offset.
	 */
	private static function after_char( string $h, string $char, int $from ): int {
		$at = strpos( $h, $char, $from );
		return false === $at ? strlen( $h ) : $at + 1;
	}

	/**
	 * Offset after a comment that starts at $i (just after "<!--").
	 *
	 * @param string $h HTML.
	 * @param int    $i Offset.
	 */
	private static function comment_end( string $h, int $i ): int {
		if ( '>' === ( $h[ $i ] ?? '' ) ) {
			return $i + 1;
		}
		if ( '->' === substr( $h, $i, 2 ) ) {
			return $i + 2;
		}
		$a = strpos( $h, '-->', $i );
		$b = strpos( $h, '--!>', $i );
		if ( false === $a && false === $b ) {
			return strlen( $h );
		}
		return ( false === $b || ( false !== $a && $a < $b ) ) ? $a + 3 : $b + 4;
	}

	/**
	 * Offset of the end tag that closes a raw text element such as <style>.
	 *
	 * @param string $h    HTML.
	 * @param int    $i    Offset after the start tag.
	 * @param string $name Lower-case tag name.
	 */
	private static function raw_text_end( string $h, int $i, string $name ): int {
		while ( false !== ( $at = stripos( $h, '</' . $name, $i ) ) ) {
			$c = $h[ $at + 2 + strlen( $name ) ] ?? '';
			if ( '' === $c || false !== strpos( self::HTML_SPACE . '/>', $c ) ) {
				return $at;
			}
			$i = $at + 1;
		}
		return strlen( $h );
	}

	/**
	 * When a user without unfiltered_html saves a post, remove the tool attributes.
	 * WordPress passes slashed content to this filter.
	 *
	 * @param mixed $content Slashed post content.
	 * @return mixed
	 */
	public static function filter_saved_content( $content ) {
		if ( ! is_string( $content ) || current_user_can( 'unfiltered_html' ) ) {
			return $content;
		}
		return wp_slash( self::strip_markers( wp_unslash( $content ) ) );
	}

	/**
	 * On output, remove the tool attributes from posts whose author may not post unfiltered HTML.
	 * This also covers posts saved before the plugin was active.
	 *
	 * @param mixed $content Post content.
	 * @return mixed
	 */
	public static function filter_post_content( $content ) {
		if ( ! is_string( $content ) ) {
			return $content;
		}
		$post = function_exists( 'get_post' ) ? get_post() : null;
		if ( $post && ! empty( $post->post_author ) && user_can( (int) $post->post_author, 'unfiltered_html' ) ) {
			return $content;
		}
		return self::strip_markers( $content );
	}

	/**
	 * True on WooCommerce cart, checkout and account pages, where nothing is exposed.
	 */
	public static function is_sensitive_page(): bool {
		foreach ( array( 'is_cart', 'is_checkout', 'is_account_page', 'is_wc_endpoint_url' ) as $fn ) {
			if ( function_exists( $fn ) && $fn() ) {
				return true;
			}
		}
		return false;
	}

	/**
	 * True when a form action stays on this site: empty, relative, or http(s) on the home URL's host.
	 *
	 * @param string $action Form action.
	 */
	public static function is_own_address( string $action ): bool {
		$action = trim( $action );
		if ( '' === $action ) {
			return true;
		}
		$parts = wp_parse_url( $action );
		if ( false === $parts ) {
			return false;
		}
		if ( isset( $parts['scheme'] ) && ! in_array( strtolower( $parts['scheme'] ), array( 'http', 'https' ), true ) ) {
			return false;
		}
		if ( ! isset( $parts['host'] ) ) {
			return ! isset( $parts['scheme'] );
		}
		$home = wp_parse_url( home_url( '/' ), PHP_URL_HOST );
		return is_string( $home ) && strtolower( $home ) === strtolower( $parts['host'] );
	}

	/**
	 * Attributes of one start tag, names in lower case, values decoded. The first one wins, as in HTML.
	 *
	 * @param string $tag Start tag.
	 * @return array<string,string>
	 */
	public static function tag_attributes( string $tag ): array {
		$out  = array();
		$body = (string) preg_replace( '/^<[a-z0-9]+|\/?>$/i', '', $tag );
		preg_match_all( '/([^\s"\'>\/=]+)(?:\s*=\s*("[^"]*"|\'[^\']*\'|[^\s"\'>]+))?/', $body, $all, PREG_SET_ORDER );
		foreach ( $all as $m ) {
			$key = strtolower( $m[1] );
			if ( array_key_exists( $key, $out ) ) {
				continue;
			}
			$value = $m[2] ?? '';
			if ( '' !== $value && ( '"' === $value[0] || "'" === $value[0] ) ) {
				$value = substr( $value, 1, -1 );
			}
			$out[ $key ] = html_entity_decode( $value, ENT_QUOTES | ENT_HTML5, 'UTF-8' );
		}
		return $out;
	}

	/**
	 * Default settings: everything off.
	 *
	 * @return array
	 */
	public static function defaults(): array {
		return array(
			'search'             => false,
			'search_description' => '',
			'marked'             => false,
			'forms'              => array(),
		);
	}

	/**
	 * Saved settings, validated again on read.
	 *
	 * @return array
	 */
	public static function get_settings(): array {
		$saved = get_option( self::OPTION, array() );
		return self::sanitize( is_array( $saved ) ? $saved : array(), false );
	}

	/**
	 * Default description of the search tool.
	 */
	public static function default_search_description(): string {
		return 'Search this website. Fills in the site search form and opens the results page.';
	}

	/**
	 * Cut text to a number of characters, UTF-8 safe.
	 *
	 * @param string $text Text.
	 * @param int    $max  Maximum characters.
	 */
	private static function cut( string $text, int $max ): string {
		return function_exists( 'mb_substr' ) ? mb_substr( $text, 0, $max, 'UTF-8' ) : substr( $text, 0, $max );
	}

	/**
	 * Clean a description: one line of plain text, no bidi-override characters, at most 500 characters.
	 *
	 * @param mixed $value Raw value.
	 */
	public static function clean_description( $value ): string {
		if ( ! is_scalar( $value ) ) {
			return '';
		}
		$text = sanitize_text_field( (string) $value );
		$text = (string) preg_replace( '/[\x{202A}-\x{202E}\x{2066}-\x{2069}]/u', '', $text );
		return trim( self::cut( $text, self::MAX_DESC ) );
	}

	/**
	 * Report a settings problem on the settings screen.
	 *
	 * @param bool   $report Whether to report.
	 * @param string $code   Error code.
	 * @param string $message Message (plain text).
	 */
	private static function error( bool $report, string $code, string $message ): void {
		if ( $report && function_exists( 'add_settings_error' ) ) {
			add_settings_error( self::OPTION, $code, $message );
		}
	}

	/**
	 * Sanitize callback for the option. Invalid rows are dropped and reported.
	 *
	 * @param mixed $input  Submitted value.
	 * @param bool  $report Report problems with add_settings_error().
	 * @return array
	 */
	public static function sanitize( $input, bool $report = true ): array {
		$out = self::defaults();
		if ( ! is_array( $input ) ) {
			return $out;
		}
		$out['search']             = ! empty( $input['search'] ) && in_array( $input['search'], array( '1', 1, true ), true );
		$out['marked']             = ! empty( $input['marked'] ) && in_array( $input['marked'], array( '1', 1, true ), true );
		$out['search_description'] = self::clean_description( $input['search_description'] ?? '' );

		$rows  = isset( $input['forms'] ) && is_array( $input['forms'] ) ? array_values( $input['forms'] ) : array();
		$names = array();
		if ( $out['search'] ) {
			$names[ self::SEARCH_TOOL ] = true;
		}
		foreach ( array_slice( $rows, 0, self::MAX_FORMS ) as $i => $row ) {
			if ( ! is_array( $row ) ) {
				continue;
			}
			$line     = $i + 1;
			$selector = isset( $row['selector'] ) && is_scalar( $row['selector'] ) ? trim( (string) $row['selector'] ) : '';
			if ( '' === $selector ) {
				continue;
			}
			if ( strlen( $selector ) > self::MAX_SELECTOR || ! preg_match( self::SELECTOR_RE, $selector ) ) {
				/* translators: %d: row number. */
				self::error( $report, 'selector', sprintf( __( 'Row %d: the CSS selector has characters that are not allowed.', 'webmcp-kit' ), $line ) );
				continue;
			}
			$kind = isset( $row['kind'] ) && is_string( $row['kind'] ) ? $row['kind'] : '';
			if ( ! in_array( $kind, self::KINDS, true ) ) {
				/* translators: %d: row number. */
				self::error( $report, 'kind', sprintf( __( 'Row %d: choose search, contact, booking or custom.', 'webmcp-kit' ), $line ) );
				continue;
			}
			$name = isset( $row['name'] ) && is_scalar( $row['name'] ) ? trim( (string) $row['name'] ) : '';
			if ( '' !== $name && ! preg_match( self::NAME_RE, $name ) ) {
				/* translators: %d: row number. */
				self::error( $report, 'name', sprintf( __( 'Row %d: the tool name must start with a letter and use only letters, digits, _ or - (at most 30).', 'webmcp-kit' ), $line ) );
				continue;
			}
			$description = self::clean_description( $row['description'] ?? '' );
			if ( 'custom' === $kind && ( '' === $name || '' === $description ) ) {
				/* translators: %d: row number. */
				self::error( $report, 'custom', sprintf( __( 'Row %d: a custom tool needs a name and a description.', 'webmcp-kit' ), $line ) );
				continue;
			}
			$key = '' !== $name ? $name : self::DEFAULT_NAMES[ $kind ];
			if ( isset( $names[ $key ] ) ) {
				/* translators: %d: row number. */
				self::error( $report, 'duplicate', sprintf( __( 'Row %d: another row already uses this tool name.', 'webmcp-kit' ), $line ) );
				continue;
			}
			$names[ $key ] = true;
			$mode          = isset( $row['mode'] ) && in_array( $row['mode'], self::MODES, true ) ? $row['mode'] : 'declarative';
			$out['forms'][] = array(
				'selector'    => $selector,
				'kind'        => $kind,
				'name'        => $name,
				'description' => $description,
				'mode'        => $mode,
			);
		}
		return $out;
	}

	/**
	 * Register the option with the Settings API (which adds and checks the nonce).
	 */
	public static function register_settings(): void {
		register_setting(
			self::GROUP,
			self::OPTION,
			array(
				'type'              => 'array',
				'sanitize_callback' => array( self::class, 'sanitize' ),
				'default'           => self::defaults(),
				'show_in_rest'      => false,
			)
		);
	}

	/**
	 * Add Settings → WebMCP Kit for administrators.
	 */
	public static function admin_menu(): void {
		add_options_page(
			__( 'WebMCP Kit', 'webmcp-kit' ),
			__( 'WebMCP Kit', 'webmcp-kit' ),
			self::CAPABILITY,
			self::PAGE,
			array( self::class, 'render_settings_page' )
		);
	}

	/**
	 * Settings link on the Plugins screen.
	 *
	 * @param array $links Links.
	 * @return array
	 */
	public static function action_links( $links ): array {
		$links   = is_array( $links ) ? $links : array();
		$links[] = '<a href="' . esc_url( admin_url( 'options-general.php?page=' . self::PAGE ) ) . '">' . esc_html__( 'Settings', 'webmcp-kit' ) . '</a>';
		return $links;
	}

	/**
	 * Front-end configuration passed to the script.
	 *
	 * @param array $settings Settings.
	 * @return array
	 */
	public static function script_config( array $settings ): array {
		$forms = array();
		foreach ( $settings['forms'] as $row ) {
			$entry = array(
				'selector' => $row['selector'],
				'kind'     => $row['kind'],
				'mode'     => $row['mode'],
			);
			if ( '' !== $row['name'] ) {
				$entry['name'] = $row['name'];
			}
			if ( '' !== $row['description'] ) {
				$entry['description'] = $row['description'];
			}
			$forms[] = $entry;
		}
		return array(
			'forms'  => $forms,
			'marked' => (bool) $settings['marked'],
		);
	}

	/**
	 * JSON safe to place inside a <script> element.
	 *
	 * @param mixed $data Data.
	 */
	public static function script_json( $data ): string {
		return (string) wp_json_encode( $data, JSON_HEX_TAG | JSON_HEX_AMP | JSON_HEX_APOS | JSON_HEX_QUOT | JSON_UNESCAPED_UNICODE );
	}

	/**
	 * Load the library on the front end only, and only when a form is configured.
	 */
	public static function enqueue(): void {
		if ( is_admin() || self::is_sensitive_page() ) {
			return;
		}
		$settings = self::get_settings();
		if ( empty( $settings['forms'] ) && empty( $settings['marked'] ) ) {
			return;
		}
		wp_register_script(
			self::HANDLE,
			plugins_url( 'assets/webmcp-kit.js', self::$file ),
			array(),
			self::VERSION,
			array(
				'in_footer' => true,
				'strategy'  => 'defer',
			)
		);
		wp_add_inline_script( self::HANDLE, 'window.WebMCPKitConfig = ' . self::script_json( self::script_config( $settings ) ) . ';', 'before' );
		wp_enqueue_script( self::HANDLE );
	}

	/**
	 * Add read-only WebMCP attributes to the core search form (classic and block).
	 * Works without JavaScript. Only GET forms that send to this site are marked; forms that already
	 * have a toolname are left alone. Nothing is added on cart, checkout and account pages.
	 *
	 * @param mixed $html Search form HTML.
	 * @return mixed
	 */
	public static function filter_search_form( $html ) {
		if ( ! is_string( $html ) || '' === $html || is_admin() || self::is_sensitive_page() ) {
			return $html;
		}
		$settings = self::get_settings();
		if ( empty( $settings['search'] ) ) {
			return $html;
		}
		if ( ! preg_match( '/<form(?=[\s\/>])(?:"[^"]*"|\'[^\']*\'|[^\'">])*>/i', $html, $match, PREG_OFFSET_CAPTURE ) ) {
			return $html;
		}
		$tag    = $match[0][0];
		$offset = $match[0][1];
		$attrs  = self::tag_attributes( $tag );
		$method = strtolower( trim( $attrs['method'] ?? '' ) );
		if ( ( '' !== $method && 'get' !== $method ) || array_key_exists( 'toolname', $attrs ) ) {
			return $html;
		}
		if ( ! self::is_own_address( $attrs['action'] ?? '' ) ) {
			return $html;
		}
		$description = '' !== $settings['search_description'] ? $settings['search_description'] : self::default_search_description();
		// Built by concatenation, never as a regex replacement, so "$1" or "\1" in a description stays literal.
		$new_tag = '<form toolname="' . esc_attr( self::SEARCH_TOOL ) . '" tooldescription="' . esc_attr( $description ) . '" toolautosubmit' . substr( $tag, 5 );
		$html    = substr_replace( $html, $new_tag, $offset, strlen( $tag ) );

		if ( preg_match( '/<input\b[^>]*\bname\s*=\s*["\']s["\'][^>]*>/i', $html, $input, PREG_OFFSET_CAPTURE ) && false === stripos( $input[0][0], 'toolparamdescription' ) ) {
			$new_input = '<input toolparamdescription="' . esc_attr__( 'Words to search for.', 'webmcp-kit' ) . '"' . substr( $input[0][0], 6 );
			$html      = substr_replace( $html, $new_input, $input[0][1], strlen( $input[0][0] ) );
		}
		return $html;
	}

	/**
	 * Settings page. Administrators only.
	 */
	public static function render_settings_page(): void {
		if ( ! current_user_can( self::CAPABILITY ) ) {
			wp_die( esc_html__( 'You do not have permission to change these settings.', 'webmcp-kit' ), '', array( 'response' => 403 ) );
		}
		$s    = self::get_settings();
		$name = self::OPTION;
		$rows = $s['forms'];
		while ( count( $rows ) < self::MAX_FORMS ) {
			$rows[] = array(
				'selector'    => '',
				'kind'        => 'contact',
				'name'        => '',
				'description' => '',
				'mode'        => 'declarative',
			);
		}
		?>
		<div class="wrap">
			<h1><?php echo esc_html__( 'WebMCP Kit', 'webmcp-kit' ); ?></h1>
			<p><?php echo esc_html__( 'WebMCP lets AI agents in the browser use your forms as tools. It is an experiment: a draft specification and a Chrome origin trial. Browsers without it ignore everything this plugin adds.', 'webmcp-kit' ); ?></p>
			<p><?php echo esc_html__( 'Forms that send data are never submitted by the agent alone. The agent fills them in, and the visitor checks them and presses the button. Login, admin, account, cart, checkout, payment and file-upload forms, and forms that send to another site, are refused. These checks reduce risk; they are not a guarantee, so test your forms.', 'webmcp-kit' ); ?></p>
			<?php settings_errors( self::OPTION ); ?>
			<form action="<?php echo esc_url( admin_url( 'options.php' ) ); ?>" method="post">
				<?php settings_fields( self::GROUP ); ?>
				<table class="form-table" role="presentation">
					<tr>
						<th scope="row"><?php echo esc_html__( 'Site search', 'webmcp-kit' ); ?></th>
						<td>
							<label>
								<input type="checkbox" name="<?php echo esc_attr( $name ); ?>[search]" value="1" <?php checked( $s['search'] ); ?>>
								<?php echo esc_html__( 'Let agents use the site search form (read-only).', 'webmcp-kit' ); ?>
							</label>
							<p>
								<label for="webmcp-kit-search-description"><?php echo esc_html__( 'Tool description (optional, English is best for agents):', 'webmcp-kit' ); ?></label><br>
								<input type="text" class="large-text" id="webmcp-kit-search-description" name="<?php echo esc_attr( $name ); ?>[search_description]" maxlength="500" value="<?php echo esc_attr( $s['search_description'] ); ?>" placeholder="<?php echo esc_attr( self::default_search_description() ); ?>">
							</p>
						</td>
					</tr>
					<tr>
						<th scope="row"><?php echo esc_html__( 'Marked forms', 'webmcp-kit' ); ?></th>
						<td>
							<label>
								<input type="checkbox" name="<?php echo esc_attr( $name ); ?>[marked]" value="1" <?php checked( $s['marked'] ); ?>>
								<?php echo esc_html__( 'Also expose forms that your theme marks with the data-webmcp attribute.', 'webmcp-kit' ); ?>
							</label>
							<p class="description"><strong><?php echo esc_html__( 'Warning:', 'webmcp-kit' ); ?></strong> <?php echo esc_html__( 'anyone who can put a data-webmcp attribute on a page can turn a form into a tool and write what agents read about it. Turn this on only if everyone who can publish HTML on this site is trusted. The plugin removes these attributes from posts by users who cannot post unfiltered HTML and from comments. Forms that send to another site are always refused.', 'webmcp-kit' ); ?></p>
						</td>
					</tr>
				</table>

				<h2><?php echo esc_html__( 'Forms by CSS selector', 'webmcp-kit' ); ?></h2>
				<p><?php echo esc_html__( 'Leave the selector empty to skip a row. The name is optional for search, contact and booking.', 'webmcp-kit' ); ?></p>
				<table class="widefat striped">
					<thead>
						<tr>
							<th scope="col"><?php echo esc_html__( 'CSS selector', 'webmcp-kit' ); ?></th>
							<th scope="col"><?php echo esc_html__( 'Kind', 'webmcp-kit' ); ?></th>
							<th scope="col"><?php echo esc_html__( 'Tool name', 'webmcp-kit' ); ?></th>
							<th scope="col"><?php echo esc_html__( 'Description', 'webmcp-kit' ); ?></th>
							<th scope="col"><?php echo esc_html__( 'Mode', 'webmcp-kit' ); ?></th>
						</tr>
					</thead>
					<tbody>
					<?php foreach ( $rows as $i => $row ) : ?>
						<?php $base = $name . '[forms][' . (int) $i . ']'; ?>
						<tr>
							<td><input type="text" class="regular-text code" maxlength="200" aria-label="<?php echo esc_attr__( 'CSS selector', 'webmcp-kit' ); ?>" name="<?php echo esc_attr( $base ); ?>[selector]" value="<?php echo esc_attr( $row['selector'] ); ?>" placeholder="#contact-form"></td>
							<td>
								<select aria-label="<?php echo esc_attr__( 'Kind', 'webmcp-kit' ); ?>" name="<?php echo esc_attr( $base ); ?>[kind]">
									<?php foreach ( self::KINDS as $kind ) : ?>
										<option value="<?php echo esc_attr( $kind ); ?>" <?php selected( $row['kind'], $kind ); ?>><?php echo esc_html( $kind ); ?></option>
									<?php endforeach; ?>
								</select>
							</td>
							<td><input type="text" class="regular-text code" maxlength="30" aria-label="<?php echo esc_attr__( 'Tool name', 'webmcp-kit' ); ?>" name="<?php echo esc_attr( $base ); ?>[name]" value="<?php echo esc_attr( $row['name'] ); ?>"></td>
							<td><input type="text" class="large-text" maxlength="500" aria-label="<?php echo esc_attr__( 'Description', 'webmcp-kit' ); ?>" name="<?php echo esc_attr( $base ); ?>[description]" value="<?php echo esc_attr( $row['description'] ); ?>"></td>
							<td>
								<select aria-label="<?php echo esc_attr__( 'Mode', 'webmcp-kit' ); ?>" name="<?php echo esc_attr( $base ); ?>[mode]">
									<?php foreach ( self::MODES as $mode ) : ?>
										<option value="<?php echo esc_attr( $mode ); ?>" <?php selected( $row['mode'], $mode ); ?>><?php echo esc_html( $mode ); ?></option>
									<?php endforeach; ?>
								</select>
							</td>
						</tr>
					<?php endforeach; ?>
					</tbody>
				</table>
				<?php submit_button(); ?>
			</form>
		</div>
		<?php
	}
}
